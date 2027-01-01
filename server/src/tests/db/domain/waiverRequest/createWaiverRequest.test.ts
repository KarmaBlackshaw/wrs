import type { TWaiverRequestCreate } from "@wrs/contract/customer";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createWaiverRequest } from "../../../../domain/waiverRequest/createWaiverRequest.ts";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertWaiverRequest } from "../../support/insertWaiverRequest.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { runRpc } from "../../support/runRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;

const create = (body: TWaiverRequestCreate, actorId = cashierId) => runHandler({ db: seeded.db, actorId, run: (ctx) => createWaiverRequest(ctx, { body }) });

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("an id that exists returns the stored request, whatever the customer", async () => {
  const { db } = seeded;
  const ownerOfRequestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002201";
  const otherId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002202";
  const unknownId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002299";
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002203";
  await insertCustomer({ db, id: ownerOfRequestId });
  await insertCustomer({ db, id: otherId });
  await insertWaiverRequest({ db, id, customerId: ownerOfRequestId, requestedBy: ownerId, status: "approved" });

  const forOther = await create({ id, customerId: otherId });
  const forUnknown = await create({ id, customerId: unknownId });

  expect(forOther).toMatchObject({ id, customerId: ownerOfRequestId, status: "approved" });
  expect(forUnknown).toEqual(forOther);
  const badBody = runRpc({ db, fn: "create_waiver_request", rawArgs: { body: { id, customerId: "nope" } }, actorId: ownerId });
  await expect(badBody).rejects.toMatchObject({ statusCode: 400, body: { details: { field: "customerId" } } });
});

test("a pending request of the customer is returned, the oldest first", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002204";
  const newerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002205";
  const oldestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002206";
  const sameTimeId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002207";
  await insertCustomer({ db, id: customerId });
  await insertWaiverRequest({ db, id: sameTimeId, customerId, requestedBy: ownerId, createdAt: "2026-06-01T00:00:00Z" });
  await insertWaiverRequest({ db, id: newerId, customerId, requestedBy: ownerId, createdAt: "2026-06-02T00:00:00Z" });
  await insertWaiverRequest({ db, id: oldestId, customerId, requestedBy: ownerId, createdAt: "2026-06-01T00:00:00Z" });

  const request = await create({ customerId });

  expect(request).toMatchObject({ id: oldestId, requestedById: ownerId });
});

test("two creates at once give one request", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002208";
  await insertCustomer({ db, id: customerId });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => create({ customerId }),
    second: () => create({ customerId }, ownerId),
  });

  const rows = await db.selectFrom("approval_requests").select("id").where("customer_id", "=", customerId).execute();
  expect(areWaiting).toEqual([true, true]);
  expect(rows).toHaveLength(1);
  expect(responses.map(({ id }) => id)).toEqual([rows[0]?.id, rows[0]?.id]);
});

test("an unknown customer is refused with both details", async () => {
  const unknownId = "7a1e0c52-0b0d-4c1e-9d3a-5fabcdef2209";

  const call = create({ customerId: unknownId.toUpperCase() });

  await expect(call).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", message: "The selected customer doesn't exist.", details: { field: "customerId", customerId: unknownId } },
  });
});

test("decided requests, another customer's pending one and a given waiver do not stop a new request", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002210";
  const otherId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002211";
  const oldIds = ["7a1e0c52-0b0d-4c1e-9d3a-5f0000002212", "7a1e0c52-0b0d-4c1e-9d3a-5f0000002213", "7a1e0c52-0b0d-4c1e-9d3a-5f0000002214"] as const;
  await insertCustomer({ db, id: customerId });
  await insertCustomer({ db, id: otherId });
  await db.updateTable("customers").set({ deposit_waived: true }).where("id", "=", customerId).execute();
  await insertWaiverRequest({ db, id: oldIds[0], customerId, requestedBy: ownerId, status: "approved" });
  await insertWaiverRequest({ db, id: oldIds[1], customerId, requestedBy: ownerId, status: "rejected" });
  await insertWaiverRequest({ db, id: oldIds[2], customerId: otherId, requestedBy: ownerId });

  const request = await create({ customerId });

  expect(request).toMatchObject({ customerId, status: "pending", requestedById: cashierId });
  expect(oldIds).not.toContain(request.id);
});

test("a new request keeps the id it was sent", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002215";
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002216";
  await insertCustomer({ db, id: customerId });

  const request = await create({ id, customerId });

  const rows = await db.selectFrom("approval_requests").select("id").where("customer_id", "=", customerId).execute();
  expect(request.id).toBe(id);
  expect(rows).toEqual([{ id }]);
});
