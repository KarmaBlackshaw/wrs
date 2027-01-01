import { afterAll, beforeAll, expect, test } from "vitest";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertWaiverRequest } from "../../support/insertWaiverRequest.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runRpc } from "../../support/runRpc.ts";

const NOW = new Date("2026-06-15T04:00:00Z");

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

const reject = ({ id, reason }: { id: string; reason: string }) =>
  runRpc({ db: seeded.db, fn: "reject_waiver_request", rawArgs: { id, body: { reason } }, actorId: ownerId, now: NOW });

afterAll(async () => {
  await seeded.db.destroy();
});

test("the trimmed reason, the employee and the time are saved; the customer is not waived", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002401";
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002402";
  await insertCustomer({ db, id: customerId });
  await insertWaiverRequest({ db, id, customerId, requestedBy: ownerId });
  const reason = "\u{1F600}".repeat(255);

  await reject({ id, reason: `  ${reason}  ` });

  const request = await db
    .selectFrom("approval_requests")
    .select(["status", "decision_reason as reason", "decided_by as decidedBy", "decided_at as decidedAt"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const customer = await db.selectFrom("customers").select("deposit_waived as isWaived").where("id", "=", customerId).executeTakeFirstOrThrow();
  expect(request).toEqual({ status: "rejected", reason, decidedBy: ownerId, decidedAt: NOW });
  expect(customer.isWaived).toBe(false);
});

test("a bad reason is refused before the lookup; an unknown or decided request is refused", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002403";
  const decidedId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002404";
  const unknownId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002499";
  await insertCustomer({ db, id: customerId });
  await insertWaiverRequest({ db, id: decidedId, customerId, requestedBy: ownerId, status: "approved" });
  const badReason = { statusCode: 400, body: { details: { field: "reason" } } };

  await expect(reject({ id: unknownId, reason: "a".repeat(256) })).rejects.toMatchObject(badReason);
  await expect(reject({ id: decidedId, reason: "   " })).rejects.toMatchObject(badReason);
  await expect(reject({ id: unknownId, reason: "No" })).rejects.toMatchObject({ statusCode: 404, body: { message: "Waiver request not found." } });
  await expect(reject({ id: decidedId, reason: "No" })).rejects.toMatchObject({ statusCode: 409, body: { details: { status: "approved" } } });
});
