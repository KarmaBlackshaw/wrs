import type { TWaiverRequestStatus } from "@wrs/contract/customer";
import { afterAll, beforeAll, expect, test } from "vitest";
import { approveWaiverRequest } from "../../../../domain/waiverRequest/approveWaiverRequest.ts";
import { createWaiverRequest } from "../../../../domain/waiverRequest/createWaiverRequest.ts";
import { rejectWaiverRequest } from "../../../../domain/waiverRequest/rejectWaiverRequest.ts";
import { addDepositInsertFailure } from "../../support/addDepositInsertFailure.ts";
import { clearTrips } from "../../support/clearTrips.ts";
import { fillStation } from "../../support/fillStation.ts";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { holdEmployee } from "../../support/holdEmployee.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertWaiverRequest } from "../../support/insertWaiverRequest.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const NOW = new Date("2026-06-15T04:00:00Z");
const OWNER_ROLE_ID = "00000000-0000-4000-a000-000000000001";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;

const approve = (id: string) => runHandler({ db: seeded.db, actorId: ownerId, now: NOW, run: (ctx) => approveWaiverRequest(ctx, { id }) });

const addRequest = async ({
  customerId,
  requestId,
  held,
  status,
}: {
  customerId: string;
  requestId: string;
  held: Record<string, number>;
  status?: TWaiverRequestStatus;
}) => {
  const { db } = seeded;
  await insertCustomer({ db, id: customerId });
  await insertWaiverRequest({ db, id: requestId, customerId, requestedBy: ownerId, status });

  for (const [containerType, qty] of Object.entries(held)) {
    await insertMovementRow({ db, createdBy: ownerId, customerId, type: "to_customer", from: "station", to: "customer", isFull: true, containerType, qty });
  }
};

const readDeposits = async (customerId: string) => {
  const rows = await seeded.db
    .selectFrom("deposit_entries")
    .select([
      "container_type as containerType",
      "qty",
      "amount",
      "kind",
      "method",
      "ref_type as refType",
      "ref_id as refId",
      "created_by as createdBy",
      "created_at as createdAt",
    ])
    .where("customer_id", "=", customerId)
    .orderBy("container_type")
    .execute();

  return rows;
};

const readState = async ({ customerId, requestId }: { customerId: string; requestId: string }) => {
  const { db } = seeded;
  const customer = await db.selectFrom("customers").select("deposit_waived as isWaived").where("id", "=", customerId).executeTakeFirstOrThrow();
  const request = await db.selectFrom("approval_requests").select("status").where("id", "=", requestId).executeTakeFirstOrThrow();

  return { ...customer, ...request };
};

beforeAll(async () => {
  seeded = await openSeededApp();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });

  await seeded.db
    .insertInto("container_types")
    .values([
      { code: "jug", deliverable: false, deposit_amount: 5000 },
      { code: "cup", deliverable: false, deposit_amount: 0 },
    ])
    .execute();

  await seeded.db.insertInto("role_permissions").values({ role_id: OWNER_ROLE_ID, permission: "trips.drive" }).execute();
});

afterAll(async () => {
  await seeded.close();
});

test("one deposit per held type, with quantity and amount", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002301";
  const requestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002302";
  const otherRequestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002313";
  await addRequest({ customerId, requestId, held: { round: 3, slim: 2, jug: 1, cup: 1 } });
  await insertWaiverRequest({ db: seeded.db, id: otherRequestId, customerId, requestedBy: ownerId });
  await addRequest({ customerId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000002314", requestId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000002315", held: { round: 4 } });

  const request = await approve(requestId);

  const deposits = await readDeposits(customerId);
  const state = await readState({ customerId, requestId });
  const shared = { kind: "waived", method: null, refType: "waiver_request", refId: requestId, createdBy: ownerId, createdAt: NOW };
  const other = await readState({ customerId, requestId: otherRequestId });

  expect(request).toMatchObject({
    status: "approved",
    decidedByName: "Demo Owner",
    decidedAt: "2026-06-15T04:00:00.000Z",
    createdAt: "2026-06-01T00:00:00.000Z",
  });

  expect(state).toEqual({ status: "approved", isWaived: true });
  expect(other.status).toBe("pending");

  expect(deposits).toEqual([
    { containerType: "cup", qty: 1, amount: 0, ...shared },
    { containerType: "jug", qty: 1, amount: 5000, ...shared },
    { containerType: "round", qty: 3, amount: 60_000, ...shared },
    { containerType: "slim", qty: 2, amount: 30_000, ...shared },
  ]);
});

test("nothing held, or less than nothing: approved and waived, no deposit", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002303";
  const requestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002304";
  await addRequest({ customerId, requestId, held: { round: 1 } });
  const back = { db: seeded.db, createdBy: ownerId, customerId, type: "returned", from: "customer", to: "station", isFull: false, qty: 1 } as const;
  await insertMovementRow({ ...back, containerType: "round" });
  await insertMovementRow({ ...back, containerType: "slim" });

  await approve(requestId);

  const deposits = await readDeposits(customerId);
  const state = await readState({ customerId, requestId });
  expect(state).toEqual({ status: "approved", isWaived: true });
  expect(deposits).toEqual([]);
});

test("approve and reject at once: exactly one wins and the other gets 409 with the status", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002305";
  const requestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002306";
  await addRequest({ customerId, requestId, held: {} });
  const held = await holdTransaction(db);
  await held.selectFrom("approval_requests").select("id").where("id", "=", requestId).forKeyShare().execute();
  const reject = () => runHandler({ db, actorId: ownerId, run: (ctx) => rejectWaiverRequest(ctx, { id: requestId, body: { reason: "No" } }) });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => Promise.allSettled([approve(requestId)]),
    second: () => Promise.allSettled([reject()]),
  });

  const outcomes = responses.flat();
  const { status } = await readState({ customerId, requestId });
  expect(areWaiting).toEqual([true, true]);
  expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);

  expect(outcomes.filter((outcome) => outcome.status === "rejected")).toMatchObject([
    { reason: { statusCode: 409, body: { code: "approval.not_pending", details: { status } } } },
  ]);
});

test("a decided or unknown request is refused and no deposit is added", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002307";
  const requestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002308";
  const approvedId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002316";
  await addRequest({ customerId, requestId, held: { round: 1 }, status: "rejected" });
  await insertWaiverRequest({ db: seeded.db, id: approvedId, customerId, requestedBy: ownerId, status: "approved" });
  const toRefusal = (status: string) => ({ statusCode: 409, body: { code: "approval.not_pending", details: { status } } });

  await expect(approve(requestId)).rejects.toMatchObject(toRefusal("rejected"));
  await expect(approve(approvedId)).rejects.toMatchObject(toRefusal("approved"));
  const unknown = approve("7a1e0c52-0b0d-4c1e-9d3a-5f0000002399");
  await expect(unknown).rejects.toMatchObject({ statusCode: 404, body: { message: "Waiver request not found." } });
  const deposits = await readDeposits(customerId);
  expect(deposits).toEqual([]);
});

test("a deposit that fails leaves the request pending and the customer not waived", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002309";
  const requestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002310";
  await addRequest({ customerId, requestId, held: { round: 1 } });
  await addDepositInsertFailure(seeded.db);

  const call = approve(requestId);

  await expect(call).rejects.toThrow("planted deposit failure");
  const state = await readState({ customerId, requestId });
  expect(state).toEqual({ status: "pending", isWaived: false });
});

test("create and approve of one customer, both waiting for the customer lock, both finish", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002311";
  const requestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002312";
  await addRequest({ customerId, requestId, held: {} });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => runHandler({ db, actorId: ownerId, run: (ctx) => createWaiverRequest(ctx, { body: { customerId } }) }),
    second: () => approve(requestId),
  });

  expect(areWaiting).toEqual([true, true]);

  expect(responses).toMatchObject([
    { id: requestId, status: "pending" },
    { id: requestId, status: "approved" },
  ]);
});

test("the request is locked before the customer, and the held containers are read before the customer lock", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002317";
  const requestId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002318";
  await addRequest({ customerId, requestId, held: { round: 2 } });
  const held = await holdTransaction(db);
  await held.selectFrom("customers").select("id").where("id", "=", customerId).forUpdate().execute();

  const call = startTracked(() => approve(requestId));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  const unlocked = await db.selectFrom("approval_requests").select("id").where("id", "=", requestId).forUpdate().skipLocked().execute();
  const movement = { db: held, createdBy: ownerId, customerId, type: "to_customer", from: "station", to: "customer", isFull: true } as const;
  await insertMovementRow({ ...movement, containerType: "round", qty: 3 });
  await held.commit().execute();
  await call.result;

  const deposits = await readDeposits(customerId);
  expect(isWaiting).toBe(true);
  expect(unlocked).toEqual([]);
  expect(deposits.map(({ qty }) => qty)).toEqual([2]);
});

test.each<{ name: string; customerId: string; requestId: string; held: Record<string, number>; expected: object[] }>([
  {
    name: "the one type the customer holds",
    customerId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000002319",
    requestId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000002320",
    held: { round: 3 },
    expected: [{ containerType: "round", qty: 3, amount: 60_000 }],
  },
  {
    name: "only the second of two held types",
    customerId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000002321",
    requestId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000002322",
    held: { jug: 2, round: 4 },
    expected: [
      { containerType: "jug", qty: 2, amount: 10_000 },
      { containerType: "round", qty: 4, amount: 80_000 },
    ],
  },
])("an approver who is loaded out with $name at the same time does not deadlock", async ({ customerId, requestId, held, expected }) => {
  const { app, db } = seeded;
  await clearTrips(db);
  await addRequest({ customerId, requestId, held });
  await fillStation({ db, containerType: "round", full: 100 });
  const productId = await insertPricedProduct({ db, name: `Waiver round ${requestId}`, amount: 3500, containerType: "round" });
  const cookies = await logInCookies({ app, username: "owner" });
  const blocker = await holdEmployee({ db, id: ownerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held: blocker,
    first: () => postRpc({ app, cookies, fn: "load_out_trip", payload: { body: { riderId: ownerId, lines: [{ productId, loaded: 1 }] } } }),
    second: () => postRpc({ app, cookies, fn: "approve_waiver_request", payload: { id: requestId } }),
  });

  const deposits = await readDeposits(customerId);
  const state = await readState({ customerId, requestId });
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(state).toEqual({ status: "approved", isWaived: true });
  expect(deposits.map(({ containerType, qty, amount }) => ({ containerType, qty, amount }))).toEqual(expected);
});
