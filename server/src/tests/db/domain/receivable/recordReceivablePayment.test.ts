import { randomUUID } from "node:crypto";
import type { TReceivablePaymentCreate } from "@wrs/contract/receivable";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getCurrentDrawer } from "../../../../domain/drawer/getCurrentDrawer.ts";
import { recordReceivablePayment } from "../../../../domain/receivable/recordReceivablePayment.ts";
import { clearTrips } from "../../support/clearTrips.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runHandler } from "../../support/runHandler.ts";

const NOW = new Date("2026-06-15T04:00:00.123Z");
const EARLIER = "2026-06-01T00:00:00.000Z";
const OPENING_CASH = 1000;

let desk: Awaited<ReturnType<typeof openTripDesk>>;

const pay = (body: TReceivablePaymentCreate) =>
  runHandler({ db: desk.db, actorId: desk.ids.owner, now: NOW, run: (ctx) => recordReceivablePayment(ctx, { body }) });

const send = (body: object) => desk.send({ as: "owner", fn: "record_receivable_payment", payload: { body } });

const addCustomer = async (owed: number) => {
  const { db } = desk;
  const id = await insertBuyer({ db });
  await db.updateTable("customers").set({ first_name: "Lita", last_name: "Ramos" }).where("id", "=", id).execute();

  if (owed !== 0) {
    await insertCreditAdjustment({ db, customerId: id, amount: owed, createdAt: EARLIER });
  }

  return id;
};

const readPayment = (id: string) => desk.db.selectFrom("payments").selectAll().where("id", "=", id).executeTakeFirstOrThrow();

const readAmounts = async (customerId: string) => {
  const rows = await desk.db.selectFrom("payments").select("amount").where("customer_id", "=", customerId).orderBy("amount").execute();

  return rows.map(({ amount }) => amount);
};

const toOverBalance = (details: { customerId: string; amount: number; creditBalance: number }) => ({
  statusCode: 422,
  body: { code: "payment.over_balance", message: "Payment is more than the customer owes.", details },
});

beforeAll(async () => {
  desk = await openTripDesk();
  await desk.logIn("owner");
});

beforeEach(async () => {
  const { db, ids } = desk;
  await clearTrips(db);

  await db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  await insertDrawerSession({ db, id: randomUUID(), cashierId: ids.owner, openingCash: OPENING_CASH });
});

afterAll(async () => {
  await desk.close();
});

test.each(["cash", "e_wallet"] as const)("an owner payment in %s is in no drawer and on no trip", async (method) => {
  const customerId = await addCustomer(1000);

  const payment = await pay({ customerId, amount: 400, method });

  const row = await readPayment(payment.id);
  const current = await runHandler({ db: desk.db, actorId: desk.ids.owner, now: NOW, run: getCurrentDrawer });

  expect(payment).toEqual({
    id: payment.id,
    customerId,
    customerName: "Lita Ramos",
    amount: 400,
    method,
    source: "owner",
    tripId: null,
    drawerSessionId: null,
    collectedBy: desk.ids.owner,
    byName: "Demo Owner",
    voidedAt: null,
    createdAt: NOW.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  });

  expect(row).toEqual({
    id: payment.id,
    customer_id: customerId,
    amount: 400,
    method,
    collected_by: desk.ids.owner,
    source: "owner",
    trip_id: null,
    drawer_session_id: null,
    created_at: NOW,
    updated_at: expect.any(Date),
    voided_at: null,
  });

  expect(current?.breakdown).toMatchObject({ cashPayments: 0, expected: OPENING_CASH });
});

test("the exact rest is taken and one more is not", async () => {
  const customerId = await addCustomer(1000);

  await pay({ customerId, amount: 400, method: "cash" });
  await pay({ customerId, amount: 600, method: "cash" });

  await expect(pay({ customerId, amount: 1, method: "cash" })).rejects.toEqual(
    expect.objectContaining(toOverBalance({ customerId, amount: 1, creditBalance: 0 }))
  );

  const amounts = await readAmounts(customerId);
  expect(amounts).toEqual([400, 600]);
});

test("the id of the caller is used, and ids in capitals come back in lower case", async () => {
  const id = randomUUID();
  const customerId = await addCustomer(1000);

  const payment = await pay({ id: id.toUpperCase(), customerId: customerId.toUpperCase(), amount: 400, method: "cash" });

  expect(payment).toMatchObject({ id, customerId });
});

test.each([
  { name: "an open trip", toTripId: () => insertTrip({ db: desk.db, riderId: desk.ids.rider1, status: "open" }) },
  { name: "a text that is no id", toTripId: async () => "trip" },
])("a trip id with $name is ignored", async ({ toTripId }) => {
  const customerId = await addCustomer(1000);
  const tripId = await toTripId();

  const response = await send({ customerId, amount: 400, method: "cash", tripId });

  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ source: "owner", tripId: null, drawerSessionId: null });
});

test.each([
  { name: "one more than is owed", owed: 1000, amount: 1001 },
  { name: "a customer who owes nothing", owed: 0, amount: 1 },
  { name: "a customer who owes less than nothing", owed: -500, amount: 1 },
])("$name is refused and saves no row", async ({ owed, amount }) => {
  const customerId = await addCustomer(owed);
  const otherId = await addCustomer(5000);

  const call = pay({ customerId: customerId.toUpperCase(), amount, method: "cash" });

  await expect(call).rejects.toEqual(expect.objectContaining(toOverBalance({ customerId, amount, creditBalance: owed })));
  const amounts = await readAmounts(customerId);
  const otherAmounts = await readAmounts(otherId);
  expect([amounts, otherAmounts]).toEqual([[], []]);
});

test("an unknown customer is refused", async () => {
  const call = pay({ customerId: randomUUID(), amount: 1, method: "cash" });

  await expect(call).rejects.toEqual(
    expect.objectContaining({
      statusCode: 422,
      body: { code: "reference.not_found", message: "Customer not found.", details: { field: "customerId" } },
    })
  );
});

test("an equal payment without an id is a new payment while the balance covers it", async () => {
  const customerId = await addCustomer(1000);
  const body = { customerId, amount: 400, method: "cash" } as const;

  const first = await pay(body);
  const second = await pay(body);
  const third = pay(body);

  expect(second.id).not.toBe(first.id);
  await expect(third).rejects.toEqual(expect.objectContaining(toOverBalance({ customerId, amount: 400, creditBalance: 200 })));
  const amounts = await readAmounts(customerId);
  expect(amounts).toEqual([400, 400]);
});

test.each([
  { name: "the rest still covers it", amount: 400, statusCode: 409 },
  { name: "the rest is too small", amount: 600, statusCode: 422 },
])("the same payment with the same id is saved once when $name", async ({ amount, statusCode }) => {
  const customerId = await addCustomer(1000);
  const body = { id: randomUUID(), customerId, amount, method: "cash" };

  const refusal =
    statusCode === 409
      ? { code: "conflict", message: "This record already exists." }
      : toOverBalance({ customerId, amount, creditBalance: 1000 - amount }).body;

  const first = await send(body);
  const second = await send(body);

  const amounts = await readAmounts(customerId);
  expect([first.statusCode, second.statusCode]).toEqual([200, statusCode]);
  expect(second.json()).toEqual(refusal);
  expect(amounts).toEqual([amount]);
});
