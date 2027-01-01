import type { TCustomerUpdate } from "@wrs/contract/customer";
import { afterAll, beforeAll, expect, test } from "vitest";
import { updateCustomer } from "../../../../domain/customer/updateCustomer.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const NOW = new Date("2026-06-15T04:00:00Z");

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let riderId: string;

const addCustomer = async ({ id, intervalDays }: { id: string; intervalDays: number }) => {
  await insertCustomer({ db: seeded.db, id });
  await seeded.db.updateTable("customers").set({ rider_id: riderId, delivery_interval_days: intervalDays }).where("id", "=", id).execute();
};

const update = ({ id, body }: { id: string; body: TCustomerUpdate }) =>
  runHandler({ db: seeded.db, actorId: ownerId, now: NOW, run: (ctx) => updateCustomer(ctx, { id, body }) });

const readOwnershipEvents = async (customerId: string) => {
  const rows = await seeded.db.selectFrom("customer_ownerships").select("event").where("customer_id", "=", customerId).execute();

  return rows.map(({ event }) => event);
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;

  ownerId = await readEmployeeId({ db, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
  riderId = await readEmployeeId({ db, username: "rider1" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("a release that waits for a new interval records the event of that interval", async () => {
  const { db } = seeded;
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001601";
  await addCustomer({ id, intervalDays: 1 });
  await insertDelivery({ db, customerId: id, amount: 500, createdAt: "2026-06-10T02:00:00Z" });
  const held = await holdTransaction(db);
  await held.updateTable("customers").set({ delivery_interval_days: 30 }).where("id", "=", id).execute();

  const call = startTracked(() => update({ id, body: { riderId: null } }));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const customer = await call.result;

  const events = await readOwnershipEvents(id);
  expect(isWaiting).toBe(true);
  expect(customer).toMatchObject({ riderId: null, nextDueOn: "2026-07-10" });
  expect(events).toEqual(["released_early"]);
});

test("a rider who may not drive is refused and the old rider stays", async () => {
  const { db } = seeded;
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001602";
  await addCustomer({ id, intervalDays: 7 });

  const call = update({ id, body: { riderId: cashierId } });

  await expect(call).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", details: { field: "riderId", riderId: cashierId } },
  });

  const customer = await db.selectFrom("customers").select("rider_id as riderId").where("id", "=", id).executeTakeFirstOrThrow();
  const events = await readOwnershipEvents(id);
  expect(customer.riderId).toBe(riderId);
  expect(events).toEqual([]);
});
