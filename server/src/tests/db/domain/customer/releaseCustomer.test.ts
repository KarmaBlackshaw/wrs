import { afterAll, beforeAll, expect, test } from "vitest";
import { releaseCustomer } from "../../../../domain/customer/releaseCustomer.ts";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { runRpc } from "../../support/runRpc.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const NOW = new Date("2026-06-15T04:00:00Z");

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let riderId: string;

const release = (id: string, now = NOW) => runHandler({ db: seeded.db, actorId: ownerId, now, run: (ctx) => releaseCustomer(ctx, { id }) });

const readOwnerships = async (customerId: string) => {
  const rows = await seeded.db
    .selectFrom("customer_ownerships")
    .select(["event", "rider_id as riderId", "by_employee_id as byId"])
    .where("customer_id", "=", customerId)
    .execute();

  return rows;
};

const readUpdatedAt = async (id: string) => {
  const { updatedAt } = await seeded.db.selectFrom("customers").select("updated_at as updatedAt").where("id", "=", id).executeTakeFirstOrThrow();

  return updatedAt.toISOString();
};

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  riderId = await readEmployeeId({ db: seeded.db, username: "rider1" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("a release before the due day is early, on the due day it is not", async () => {
  const { db } = seeded;
  const dueTomorrowId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001801";
  const dueTodayId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001802";

  for (const [id, intervalDays] of [
    [dueTomorrowId, 6],
    [dueTodayId, 5],
  ] as const) {
    await insertCustomer({ db, id, riderId });
    await db.updateTable("customers").set({ delivery_interval_days: intervalDays }).where("id", "=", id).execute();
    await insertDelivery({ db, customerId: id, amount: 500, createdAt: "2026-06-10T02:00:00Z" });
  }

  const updatedBefore = await readUpdatedAt(dueTomorrowId);

  const dueTomorrow = await release(dueTomorrowId);
  const dueToday = await release(dueTodayId);

  const updatedAfter = await readUpdatedAt(dueTomorrowId);
  const early = await readOwnerships(dueTomorrowId);
  const onTime = await readOwnerships(dueTodayId);
  expect([dueTomorrow.riderId, dueToday.riderId]).toEqual([null, null]);
  expect(dueTomorrow.updatedAt).toBe(updatedAfter);
  expect(updatedAfter).not.toBe(updatedBefore);
  expect(early).toEqual([{ event: "released_early", riderId: null, byId: ownerId }]);
  expect(onTime).toEqual([{ event: "released", riderId: null, byId: ownerId }]);
});

test("a customer without a rider comes back unchanged and nothing is written", async () => {
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001803";
  await insertCustomer({ db: seeded.db, id });

  const customer = await release(id);

  const ownerships = await readOwnerships(id);
  expect(customer).toMatchObject({ id, riderId: null, updatedAt: "2026-01-01T00:00:00.000Z" });
  expect(ownerships).toEqual([]);
});

test("a release that waits for a new rider clears that rider", async () => {
  const { db } = seeded;
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001804";
  await insertCustomer({ db, id });
  const held = await holdTransaction(db);
  await held.updateTable("customers").set({ rider_id: riderId }).where("id", "=", id).execute();

  const call = startTracked(() => release(id));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const customer = await call.result;

  const ownerships = await readOwnerships(id);
  expect(isWaiting).toBe(true);
  expect(customer.riderId).toBeNull();
  expect(ownerships).toEqual([{ event: "released", riderId: null, byId: ownerId }]);
});

test("no delivery or no interval is not early, and the rider keeps the other customers", async () => {
  const { db } = seeded;
  const undeliveredId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001805";
  const noIntervalId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001806";
  const otherId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001807";
  await insertCustomer({ db, id: undeliveredId, riderId, status: "pending" });
  await db.updateTable("customers").set({ delivery_interval_days: 30 }).where("id", "=", undeliveredId).execute();
  await insertCustomer({ db, id: noIntervalId, riderId });
  await insertDelivery({ db, customerId: noIntervalId, amount: 500, createdAt: "2026-06-10T02:00:00Z" });
  await insertCustomer({ db, id: otherId, riderId });
  const held = await holdCustomer({ db, id: otherId });

  const call = startTracked(() => release(undeliveredId));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  await call.result;
  await release(noIntervalId);

  const undelivered = await readOwnerships(undeliveredId);
  const noInterval = await readOwnerships(noIntervalId);
  const other = await db.selectFrom("customers").select("rider_id as riderId").where("id", "=", otherId).executeTakeFirstOrThrow();
  expect(isWaiting).toBe(false);
  expect([...undelivered, ...noInterval].map(({ event }) => event)).toEqual(["released", "released"]);
  expect(other.riderId).toBe(riderId);
});

test("the due day starts at midnight in Manila", async () => {
  const { db } = seeded;
  const beforeId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001808";
  const atId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001809";

  for (const id of [beforeId, atId]) {
    await insertCustomer({ db, id, riderId });
    await db.updateTable("customers").set({ delivery_interval_days: 6 }).where("id", "=", id).execute();
    await insertDelivery({ db, customerId: id, amount: 500, createdAt: "2026-06-10T02:00:00Z" });
  }

  await release(beforeId, new Date("2026-06-15T15:59:59.999Z"));
  await release(atId, new Date("2026-06-15T16:00:00Z"));

  const ownerships = [await readOwnerships(beforeId), await readOwnerships(atId)];
  expect(ownerships.flat().map(({ event }) => event)).toEqual(["released_early", "released"]);
});

test("a confirmEarly of null is refused before the lookup, and false still releases early", async () => {
  const { db } = seeded;
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001810";
  const unknownId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001899";
  await insertCustomer({ db, id, riderId });
  await db.updateTable("customers").set({ delivery_interval_days: 30 }).where("id", "=", id).execute();
  await insertDelivery({ db, customerId: id, amount: 500, createdAt: "2026-06-10T02:00:00Z" });

  const send = (customerId: string, confirmEarly: boolean | null) =>
    runRpc({ db, fn: "release_customer", rawArgs: { id: customerId, body: { confirmEarly } }, actorId: ownerId, now: NOW });

  await expect(send(unknownId, null)).rejects.toMatchObject({ statusCode: 400, body: { details: { field: "confirmEarly" } } });
  await send(id, false);

  const ownerships = await readOwnerships(id);
  expect(ownerships.map(({ event }) => event)).toEqual(["released_early"]);
});
