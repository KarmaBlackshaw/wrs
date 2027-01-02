import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";

const AT = "2026-03-10T03:00:00.000Z";
const SESSION_ID = randomUUID();

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let customerId: string;

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  await desk.logIn("owner");
  customerId = await insertBuyer({ db });
  await insertDrawerSession({ db, id: SESSION_ID, cashierId: ids.washer, closedAt: AT });
});

afterAll(async () => {
  await desk.close();
});

const newTrip = (options: { cashRemitted?: number } = {}) => {
  const { db, ids } = desk;
  const status = options.cashRemitted === undefined ? "open" : "returned";

  return insertTrip({ db, riderId: ids.rider1, status, ...options });
};

const delivery = (tripId: string, amount: number, changes: { paymentType?: "cash" | "e_wallet" | "credit"; voidedAt?: string } = {}) =>
  insertTripDelivery({ db: desk.db, tripId, customerId, amount, paymentType: "cash", ...changes });

const deposit = (tripId: string, amount: number, changes: Partial<Parameters<typeof insertDepositEntry>[0]> = {}) =>
  insertDepositEntry({ db: desk.db, customerId, amount, tripId, method: "cash", ...changes });

const payment = (tripId: string, amount: number, changes: Partial<Parameters<typeof insertPayment>[0]> = {}) =>
  insertPayment({ db: desk.db, customerId, amount, createdAt: AT, tripId, method: "cash", ...changes });

const readCash = async (id: string) => {
  const response = await desk.send({ fn: "get_trip", payload: { id } });
  const { expectedCash, cashRemitted, cashVariance } = response.json();

  return { expectedCash, cashRemitted, cashVariance };
};

const expected = (expectedCash: number) => ({ expectedCash, cashRemitted: null, cashVariance: null });

test.each<{ name: string; add: (tripId: string) => Promise<unknown>; total: number }>([
  { name: "nothing", add: () => Promise.resolve(), total: 0 },
  { name: "a cash delivery", add: (tripId) => delivery(tripId, 10_000), total: 10_000 },
  { name: "two cash deliveries", add: async (tripId) => [await delivery(tripId, 10_000), await delivery(tripId, 7)], total: 10_007 },
  { name: "a collected cash deposit", add: (tripId) => deposit(tripId, 2000), total: 2000 },
  {
    name: "two collected cash deposits",
    add: async (tripId) => [await deposit(tripId, 2000), await deposit(tripId, 2000, { containerType: "slim" })],
    total: 4000,
  },
  { name: "a collected cash deposit of a drawer session", add: (tripId) => deposit(tripId, 2001, { drawerSessionId: SESSION_ID }), total: 2001 },
  { name: "a refunded cash deposit", add: (tripId) => deposit(tripId, 300, { kind: "refunded" }), total: -300 },
  {
    name: "two refunded cash deposits",
    add: async (tripId) => [await deposit(tripId, 300, { kind: "refunded" }), await deposit(tripId, 5, { kind: "refunded" })],
    total: -305,
  },
  { name: "a cash payment", add: (tripId) => payment(tripId, 40), total: 40 },
  { name: "a cash payment of a drawer session", add: (tripId) => payment(tripId, 41, { drawerSessionId: SESSION_ID }), total: 41 },
  { name: "two cash payments", add: async (tripId) => [await payment(tripId, 40), await payment(tripId, 40)], total: 80 },
  { name: "an e-wallet delivery", add: (tripId) => delivery(tripId, 11, { paymentType: "e_wallet" }), total: 0 },
  { name: "a credit delivery", add: (tripId) => delivery(tripId, 12, { paymentType: "credit" }), total: 0 },
  { name: "a voided cash delivery", add: (tripId) => delivery(tripId, 13, { voidedAt: AT }), total: 0 },
  { name: "an e-wallet deposit", add: (tripId) => deposit(tripId, 14, { method: "e_wallet" }), total: 0 },
  { name: "a collected deposit without a method", add: (tripId) => deposit(tripId, 15, { method: undefined }), total: 0 },
  { name: "an e-wallet refund", add: (tripId) => deposit(tripId, 16, { kind: "refunded", method: "e_wallet" }), total: 0 },
  { name: "a refund from a drawer session", add: (tripId) => deposit(tripId, 17, { kind: "refunded", drawerSessionId: SESSION_ID }), total: 0 },
  { name: "a forfeited deposit", add: (tripId) => deposit(tripId, 18, { kind: "forfeited" }), total: 0 },
  { name: "a waived deposit", add: (tripId) => deposit(tripId, 19, { kind: "waived" }), total: 0 },
  { name: "an e-wallet payment", add: (tripId) => payment(tripId, 20, { method: "e_wallet" }), total: 0 },
  { name: "a voided payment", add: (tripId) => payment(tripId, 21, { voidedAt: AT }), total: 0 },
])("expected cash of a trip with $name", async ({ add, total }) => {
  const tripId = await newTrip();
  await add(tripId);

  const cash = await readCash(tripId);

  expect(cash).toEqual(expected(total));
});

const addAllParts = async (tripId: string) => {
  await delivery(tripId, 10_000);
  await deposit(tripId, 2000);
  await deposit(tripId, 300, { kind: "refunded" });
  await payment(tripId, 40);
};

test("every part of one trip is summed and the rows of another trip are left out", async () => {
  const tripId = await newTrip();
  const otherId = await newTrip();
  await addAllParts(tripId);
  await delivery(otherId, 500_000);
  await deposit(otherId, 60_000);
  await deposit(otherId, 7000, { kind: "refunded" });
  await payment(otherId, 800_000);

  const cash = await readCash(tripId);
  const other = await readCash(otherId);

  expect([cash, other]).toEqual([expected(11_740), expected(1_353_000)]);
});

test.each([
  { name: "short", cashRemitted: 11_000, cashVariance: -740 },
  { name: "exact", cashRemitted: 11_740, cashVariance: 0 },
  { name: "over", cashRemitted: 12_000, cashVariance: 260 },
  { name: "nothing handed in", cashRemitted: 0, cashVariance: -11_740 },
])("the variance of a received trip that is $name", async ({ cashRemitted, cashVariance }) => {
  const tripId = await newTrip({ cashRemitted });
  await addAllParts(tripId);

  const cash = await readCash(tripId);

  expect(cash).toEqual({ expectedCash: 11_740, cashRemitted, cashVariance });
});

test("sums above the integer limit are answered in full", async () => {
  const tripId = await newTrip({ cashRemitted: 5 });
  await delivery(tripId, 2_147_483_647);
  await delivery(tripId, 2_147_483_647);

  const cash = await readCash(tripId);

  expect(cash).toEqual({ expectedCash: 4_294_967_294, cashRemitted: 5, cashVariance: -4_294_967_289 });
});
