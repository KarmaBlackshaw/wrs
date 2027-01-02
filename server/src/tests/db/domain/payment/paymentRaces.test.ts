import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { holdDrawer } from "../../support/holdDrawer.ts";
import { holdTrip } from "../../support/holdTrip.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

const EARLIER = "2026-06-01T00:00:00.000Z";
const OPENING_CASH = 1000;

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let boxId: string;
let roundId: string;
let drawerId: string;

const addCustomer = async ({ owed, creditLimit }: { owed: number; creditLimit?: number }) => {
  const { db } = desk;
  const id = await insertBuyer({ db, isCreditEnabled: creditLimit !== undefined, creditLimit });

  if (owed !== 0) {
    await insertCreditAdjustment({ db, customerId: id, amount: owed, createdAt: EARLIER });
  }

  return id;
};

const payOwner = (customerId: string, amount: number) =>
  desk.send({ as: "owner", fn: "record_receivable_payment", payload: { body: { customerId, amount, method: "cash" } } });

const payCounter = (customerId: string, amount: number) =>
  desk.send({ as: "cashier", fn: "create_payment", payload: { body: { customerId, amount, method: "cash" } } });

const payOnTrip = (customerId: string, amount: number, tripId: string) =>
  desk.send({ as: "rider1", fn: "create_payment", payload: { body: { customerId, amount, method: "cash", tripId } } });

const lower = (customerId: string, amount: number) =>
  desk.send({ as: "owner", fn: "create_credit_adjustment", payload: { body: { customerId, amount: -amount, reason: "Write off" } } });

const sell = (customerId: string, qty: number) =>
  desk.send({ as: "cashier", fn: "create_walk_in_sale", payload: { body: { customerId, paymentType: "credit", lines: [toSaleLine(boxId, { qty })] } } });

const close = (countedCash: number) => desk.send({ as: "cashier", fn: "close_drawer", payload: { body: { countedCash } } });

const readPayments = (customerId: string) =>
  desk.db.selectFrom("payments").select(["amount", "source", "trip_id", "drawer_session_id"]).where("customer_id", "=", customerId).execute();

const readAdjustments = (customerId: string) =>
  desk.db.selectFrom("credit_adjustments").select("amount").where("customer_id", "=", customerId).orderBy("amount").execute();

const readSales = (customerId: string) => desk.db.selectFrom("walk_in_sales").select("amount").where("customer_id", "=", customerId).execute();

const addOpenTrip = (status: "open" | "returning") =>
  insertTrip({ db: desk.db, riderId: desk.ids.rider1, status, loadedAt: "2026-06-15T01:00:00.000Z", lines: [{ productId: roundId, loaded: 5 }] });

const OWNER_PAYMENT = { source: "owner", trip_id: null, drawer_session_id: null };

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  await db.insertInto("employee_permission_overrides").values({ employee_id: ids.rider1, permission: "receivables.collect", effect: "grant" }).execute();
  await desk.logIn("owner", "cashier", "rider1");
  boxId = await insertPricedProduct({ db, name: "Payment race box", amount: 100 });
  roundId = await insertPricedProduct({ db, name: "Payment race round", amount: 3500, containerType: "round" });
});

beforeEach(async () => {
  const { db, ids } = desk;
  await clearTrips(db);
  await db.deleteFrom("container_movements").execute();

  await db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  drawerId = randomUUID();
  await insertDrawerSession({ db, id: drawerId, cashierId: ids.cashier, openingCash: OPENING_CASH });
});

afterAll(async () => {
  await desk.close();
});

test("the second of two payments sees the first", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => payOwner(customerId, 600),
    second: () => payOwner(customerId, 600),
  });

  const payments = await readPayments(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);

  expect(responses[1]?.json()).toEqual({
    code: "payment.over_balance",
    message: "Payment is more than the customer owes.",
    details: { customerId, amount: 600, creditBalance: 400 },
  });

  expect(payments).toEqual([{ amount: 600, ...OWNER_PAYMENT }]);
});

test("a lowering adjustment sees the payment before it", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => payOwner(customerId, 1000),
    second: () => lower(customerId, 1000),
  });

  const payments = await readPayments(customerId);
  const adjustments = await readAdjustments(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);

  expect(responses[1]?.json()).toEqual({
    code: "payment.over_balance",
    message: "Adjustment is more than the customer owes.",
    details: { customerId, amount: -1000, creditBalance: 0 },
  });

  expect(payments).toEqual([{ amount: 1000, ...OWNER_PAYMENT }]);
  expect(adjustments).toEqual([{ amount: 1000 }]);
});

test("a payment sees the lowering adjustment before it", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => lower(customerId, 1000),
    second: () => payOwner(customerId, 1000),
  });

  const payments = await readPayments(customerId);
  const adjustments = await readAdjustments(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);

  expect(responses[1]?.json()).toEqual({
    code: "payment.over_balance",
    message: "Payment is more than the customer owes.",
    details: { customerId, amount: 1000, creditBalance: 0 },
  });

  expect(payments).toEqual([]);
  expect(adjustments).toEqual([{ amount: -1000 }, { amount: 1000 }]);
});

test("a payment sees the credit sale before it", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 0, creditLimit: 1000 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => sell(customerId, 5),
    second: () => payOwner(customerId, 500),
  });

  const payments = await readPayments(customerId);
  const sales = await readSales(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ customerId, amount: 500, source: "owner" });
  expect(sales).toEqual([{ amount: 500 }]);
  expect(payments).toEqual([{ amount: 500, ...OWNER_PAYMENT }]);
});

test("a credit sale sees the payment before it", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000, creditLimit: 1000 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => payOwner(customerId, 400),
    second: () => sell(customerId, 4),
  });

  const payments = await readPayments(customerId);
  const sales = await readSales(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ amount: 400 });
  expect(payments).toEqual([{ amount: 400, ...OWNER_PAYMENT }]);
  expect(sales).toEqual([{ amount: 400 }]);
});

test("a drawer that closes first takes no cash payment", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000 });
  const held = await holdDrawer({ db, id: drawerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => close(OPENING_CASH),
    second: () => payCounter(customerId, 300),
  });

  const payments = await readPayments(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[0]?.json()).toMatchObject({ expectedCash: OPENING_CASH, variance: 0 });
  expect(responses[1]?.json()).toEqual({ code: "drawer.not_open", message: "Open your drawer first." });
  expect(payments).toEqual([]);
});

test("a drawer that closes during a cash payment counts it", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => payCounter(customerId, 300),
    second: () => close(OPENING_CASH + 300),
  });

  const payments = await readPayments(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ expectedCash: OPENING_CASH + 300, variance: 0 });
  expect(payments).toEqual([{ amount: 300, source: "drawer", trip_id: null, drawer_session_id: drawerId }]);
});

test("a payment on a trip that is being received sees it returned", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000 });
  const tripId = await addOpenTrip("returning");
  const held = await holdTrip({ db, id: tripId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () =>
      desk.send({
        as: "cashier",
        fn: "receive_trip",
        payload: { id: tripId, body: { lines: [{ productId: roundId, returnedFull: 5, returnedEmpty: 0 }], cashRemitted: 0 } },
      }),
    second: () => payOnTrip(customerId, 300, tripId),
  });

  const payments = await readPayments(customerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);

  expect(responses[1]?.json()).toEqual({
    code: "trip.not_open",
    message: "This trip is no longer open.",
    details: { tripId, status: "returned" },
  });

  expect(payments).toEqual([]);
});

test("a trip cannot change its status under a payment", async () => {
  const { db } = desk;
  const customerId = await addCustomer({ owed: 1000 });
  const tripId = await addOpenTrip("open");
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: async () => {
      const response = await payOnTrip(customerId, 300, tripId);

      return response.statusCode;
    },
    second: async () => {
      const { numUpdatedRows } = await db.updateTable("trips").set({ status: "returning" }).where("id", "=", tripId).executeTakeFirstOrThrow();

      return Number(numUpdatedRows);
    },
  });

  const payments = await readPayments(customerId);
  const trip = await db.selectFrom("trips").select("status").where("id", "=", tripId).executeTakeFirstOrThrow();
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual([200, 1]);
  expect(payments).toEqual([{ amount: 300, source: "trip", trip_id: tripId, drawer_session_id: null }]);
  expect(trip).toEqual({ status: "returning" });
});
