import { randomUUID } from "node:crypto";
import type { TPaymentCreate } from "@wrs/contract/payment";
import type { TTripStatus } from "@wrs/contract/trip";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getCurrentDrawer } from "../../../../domain/drawer/getCurrentDrawer.ts";
import { createPayment } from "../../../../domain/payment/createPayment.ts";
import { getTrip } from "../../../../domain/trip/getTrip.ts";
import { clearTrips } from "../../support/clearTrips.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runHandler } from "../../support/runHandler.ts";

const NOW = new Date("2026-06-15T04:00:00.123Z");
const EARLIER = "2026-06-01T00:00:00.000Z";
const CLOSED_AT = new Date("2026-01-01T00:00:00Z");
const OPENING_CASH = 1000;

type TActorName = "cashier" | "rider1";

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let drawerId: string;

const pay = (body: TPaymentCreate, actor: TActorName = "cashier") =>
  runHandler({ db: desk.db, actorId: desk.ids[actor], now: NOW, run: (ctx) => createPayment(ctx, { body }) });

const addCustomer = async (owed: number) => {
  const { db } = desk;
  const id = await insertBuyer({ db });
  await db.updateTable("customers").set({ first_name: "Lita", last_name: "Ramos" }).where("id", "=", id).execute();

  if (owed !== 0) {
    await insertCreditAdjustment({ db, customerId: id, amount: owed, createdAt: EARLIER });
  }

  return id;
};

const addTrip = (riderId: string, status: TTripStatus) => insertTrip({ db: desk.db, riderId, status, loadedAt: "2026-06-15T01:00:00.000Z" });

const closeDrawerOf = (cashierId: string) =>
  desk.db.updateTable("drawer_sessions").set({ closed_at: CLOSED_AT }).where("cashier_id", "=", cashierId).where("closed_at", "is", null).execute();

const readPayment = (id: string) => desk.db.selectFrom("payments").selectAll().where("id", "=", id).executeTakeFirstOrThrow();

const readAmounts = async (customerId: string) => {
  const rows = await desk.db.selectFrom("payments").select("amount").where("customer_id", "=", customerId).orderBy("amount").execute();

  return rows.map(({ amount }) => amount);
};

const countPayments = async () => {
  const rows = await desk.db.selectFrom("payments").select("id").execute();

  return rows.length;
};

const toOverBalance = (details: { customerId: string; amount: number; creditBalance: number }) => ({
  statusCode: 422,
  body: { code: "payment.over_balance", message: "Payment is more than the customer owes.", details },
});

const UNKNOWN_CUSTOMER = {
  statusCode: 422,
  body: { code: "reference.not_found", message: "Customer not found.", details: { field: "customerId" } },
};

const UNKNOWN_TRIP = { statusCode: 422, body: { code: "reference.not_found", message: "Trip not found.", details: { field: "tripId" } } };

const NOT_OWNER = { statusCode: 403, body: { code: "trip.not_owner", message: "This trip belongs to another rider." } };

const NO_DRAWER = { statusCode: 409, body: { code: "drawer.not_open", message: "Open your drawer first." } };

const toNotOpen = (tripId: string, status: TTripStatus) => ({
  statusCode: 409,
  body: { code: "trip.not_open", message: "This trip is no longer open.", details: { tripId, status } },
});

beforeAll(async () => {
  desk = await openTripDesk();
  await desk.logIn("cashier");
});

beforeEach(async () => {
  const { db, ids } = desk;
  await clearTrips(db);
  await db.updateTable("drawer_sessions").set({ closed_at: CLOSED_AT }).where("closed_at", "is", null).execute();

  drawerId = randomUUID();
  await insertDrawerSession({ db, id: randomUUID(), cashierId: ids.owner, openingCash: OPENING_CASH });
  await insertDrawerSession({ db, id: drawerId, cashierId: ids.cashier, openingCash: OPENING_CASH });
});

afterAll(async () => {
  await desk.close();
});

test.each(["cash", "e_wallet"] as const)("a part and then the exact rest in %s are saved in the drawer of the caller", async (method) => {
  const customerId = await addCustomer(1000);

  const part = await pay({ customerId, amount: 400, method });
  const rest = await pay({ customerId, amount: 600, method });

  const row = await readPayment(part.id);
  const amounts = await readAmounts(customerId);

  expect(part).toEqual({
    id: part.id,
    customerId,
    customerName: "Lita Ramos",
    amount: 400,
    method,
    source: "drawer",
    tripId: null,
    drawerSessionId: drawerId,
    collectedBy: desk.ids.cashier,
    byName: "Ligaya Santos",
    voidedAt: null,
    createdAt: NOW.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  });

  expect(row).toEqual({
    id: part.id,
    customer_id: customerId,
    amount: 400,
    method,
    collected_by: desk.ids.cashier,
    source: "drawer",
    trip_id: null,
    drawer_session_id: drawerId,
    created_at: NOW,
    updated_at: expect.any(Date),
    voided_at: null,
  });

  expect(rest).toMatchObject({ amount: 600, method, source: "drawer", drawerSessionId: drawerId });
  expect(amounts).toEqual([400, 600]);
  await expect(pay({ customerId, amount: 1, method })).rejects.toEqual(expect.objectContaining(toOverBalance({ customerId, amount: 1, creditBalance: 0 })));
});

test("a trip payment needs no drawer and is saved on the trip", async () => {
  const { db, ids } = desk;
  const customerId = await addCustomer(1000);
  const tripId = await addTrip(ids.rider1, "open");
  await db.updateTable("drawer_sessions").set({ closed_at: CLOSED_AT }).where("closed_at", "is", null).execute();

  const payment = await pay({ customerId, amount: 400, method: "cash", tripId }, "rider1");

  const row = await readPayment(payment.id);

  expect(payment).toEqual({
    id: payment.id,
    customerId,
    customerName: "Lita Ramos",
    amount: 400,
    method: "cash",
    source: "trip",
    tripId,
    drawerSessionId: null,
    collectedBy: ids.rider1,
    byName: "Mario Cruz",
    voidedAt: null,
    createdAt: NOW.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  });

  expect(row).toEqual({
    id: payment.id,
    customer_id: customerId,
    amount: 400,
    method: "cash",
    collected_by: ids.rider1,
    source: "trip",
    trip_id: tripId,
    drawer_session_id: null,
    created_at: NOW,
    updated_at: expect.any(Date),
    voided_at: null,
  });
});

test("the id of the caller is used, and ids in capitals come back in lower case", async () => {
  const id = randomUUID();
  const customerId = await addCustomer(1000);
  const tripId = await addTrip(desk.ids.rider1, "open");
  const body = { id: id.toUpperCase(), customerId: customerId.toUpperCase(), amount: 400, method: "cash", tripId: tripId.toUpperCase() } as const;

  const payment = await pay(body, "rider1");

  expect(payment).toMatchObject({ id, customerId, tripId });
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

test("an unknown customer is refused and saves no row", async () => {
  const call = pay({ customerId: randomUUID(), amount: 1, method: "cash" });

  await expect(call).rejects.toEqual(expect.objectContaining(UNKNOWN_CUSTOMER));
  const saved = await countPayments();
  expect(saved).toBe(0);
});

test("an unknown trip is refused", async () => {
  const customerId = await addCustomer(1000);
  await addTrip(desk.ids.rider1, "open");

  const call = pay({ customerId, amount: 100, method: "cash", tripId: randomUUID() }, "rider1");

  await expect(call).rejects.toEqual(expect.objectContaining(UNKNOWN_TRIP));
  const saved = await countPayments();
  expect(saved).toBe(0);
});

test.each(["open", "returned"] as const)("the %s trip of another rider is refused as not owned", async (status) => {
  const customerId = await addCustomer(1000);
  await addTrip(desk.ids.rider1, "open");
  const tripId = await addTrip(desk.ids.rider2, status);

  const call = pay({ customerId, amount: 100, method: "cash", tripId }, "rider1");

  await expect(call).rejects.toEqual(expect.objectContaining(NOT_OWNER));
  const saved = await countPayments();
  expect(saved).toBe(0);
});

test.each(["returning", "returned", "reconciled"] as const)("a trip that is %s takes no payment", async (status) => {
  const customerId = await addCustomer(1000);
  const tripId = await addTrip(desk.ids.rider1, status);

  const call = pay({ customerId, amount: 100, method: "cash", tripId: tripId.toUpperCase() }, "rider1");

  await expect(call).rejects.toEqual(expect.objectContaining(toNotOpen(tripId, status)));
  const saved = await countPayments();
  expect(saved).toBe(0);
});

test("a counter payment needs an open drawer of the caller", async () => {
  const customerId = await addCustomer(1000);
  await closeDrawerOf(desk.ids.cashier);

  const call = pay({ customerId, amount: 100, method: "e_wallet" });

  await expect(call).rejects.toEqual(expect.objectContaining(NO_DRAWER));
  const saved = await countPayments();
  expect(saved).toBe(0);
});

test("a bad body is reported before the closed drawer", async () => {
  await closeDrawerOf(desk.ids.cashier);

  const response = await desk.send({ as: "cashier", fn: "create_payment", payload: { body: { customerId: randomUUID(), amount: 0, method: "cash" } } });

  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({ code: "validation", message: "Some fields are invalid.", details: { field: "amount" } });
});

test("the drawer is reported before the customer", async () => {
  await closeDrawerOf(desk.ids.cashier);

  const call = pay({ customerId: randomUUID(), amount: 100, method: "cash" });

  await expect(call).rejects.toEqual(expect.objectContaining(NO_DRAWER));
});

test("the trip is reported before the customer", async () => {
  const tripId = await addTrip(desk.ids.rider1, "returned");
  const body = { customerId: randomUUID(), amount: 100, method: "cash" } as const;

  const unknown = pay({ ...body, tripId: randomUUID() }, "rider1");
  const closed = pay({ ...body, tripId }, "rider1");

  await expect(unknown).rejects.toEqual(expect.objectContaining(UNKNOWN_TRIP));
  await expect(closed).rejects.toEqual(expect.objectContaining(toNotOpen(tripId, "returned")));
});

test("cash counts in the expected cash of the drawer and e-wallet money does not", async () => {
  const customerId = await addCustomer(1000);
  await pay({ customerId, amount: 300, method: "cash" });
  await pay({ customerId, amount: 200, method: "e_wallet" });

  const current = await runHandler({ db: desk.db, actorId: desk.ids.cashier, now: NOW, run: getCurrentDrawer });

  expect(current?.breakdown).toEqual({
    opening: OPENING_CASH,
    cashWalkIns: 0,
    cashDeposits: 0,
    cashPayments: 300,
    riderRemittances: 0,
    drawerExpenses: 0,
    depositRefunds: 0,
    voidRefunds: 0,
    expected: OPENING_CASH + 300,
  });
});

test("cash counts in the expected cash of the trip, not of a drawer, and e-wallet money in neither", async () => {
  const { db, ids } = desk;
  const customerId = await addCustomer(1000);
  const tripId = await addTrip(ids.rider1, "open");
  await pay({ customerId, amount: 300, method: "cash", tripId }, "rider1");
  await pay({ customerId, amount: 200, method: "e_wallet", tripId }, "rider1");

  const trip = await runHandler({ db, actorId: ids.rider1, now: NOW, run: (ctx) => getTrip(ctx, { id: tripId }) });
  const current = await runHandler({ db, actorId: ids.cashier, now: NOW, run: getCurrentDrawer });

  expect(trip.expectedCash).toBe(300);
  expect(current?.breakdown).toMatchObject({ cashPayments: 0, expected: OPENING_CASH });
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
  const payload = { body: { id: randomUUID(), customerId, amount, method: "cash" } };

  const refusal =
    statusCode === 409
      ? { code: "conflict", message: "This record already exists." }
      : toOverBalance({ customerId, amount, creditBalance: 1000 - amount }).body;

  const first = await desk.send({ as: "cashier", fn: "create_payment", payload });
  const second = await desk.send({ as: "cashier", fn: "create_payment", payload });

  const amounts = await readAmounts(customerId);
  expect([first.statusCode, second.statusCode]).toEqual([200, statusCode]);
  expect(second.json()).toEqual(refusal);
  expect(amounts).toEqual([amount]);
});
