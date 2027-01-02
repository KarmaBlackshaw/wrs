import type { TPaymentMethod } from "@wrs/contract/payment";
import type { TTripStatus } from "@wrs/contract/trip";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openVoidDesk } from "../../support/openVoidDesk.ts";
import { readVoidRows } from "../../support/readVoidRows.ts";

let desk: Awaited<ReturnType<typeof openVoidDesk>>;
let customerId: string;

beforeAll(async () => {
  desk = await openVoidDesk();
});

beforeEach(async () => {
  await desk.reset();
  customerId = await desk.addCustomer();
});

afterAll(async () => {
  await desk.close();
});

const toRefund = () => ({
  customer_id: customerId,
  container_type: "round",
  qty: 1,
  kind: "refunded",
  method: "cash",
  trip_id: null,
  drawer_session_id: null,
  created_by: desk.ids.cashier,
  created_at: desk.now,
});

const addCreditSale = async (drawerId: string) => {
  const saleId = await desk.addSale({ drawerId, customerId, amount: 100, paymentType: "credit" });

  return saleId;
};

const voidSale = async (saleId: string) => {
  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });
  const { deposits } = await readVoidRows({ db: desk.db, voidId: result.id });

  return deposits;
};

test("only the collected entries of the record come back, each with its own type, qty, amount and method", async () => {
  const drawerId = await desk.addDrawer();
  const saleId = await addCreditSale(drawerId);
  const otherId = await addCreditSale(drawerId);
  const source = { customerId, refType: "walk_in_sale" as const, refId: saleId };
  await desk.addDeposit({ ...source, qty: 2, amount: 20_000, method: "cash", drawerSessionId: drawerId });
  await desk.addDeposit({ ...source, containerType: "slim", qty: 3, amount: 15_000, method: "e_wallet", drawerSessionId: drawerId });
  await desk.addDeposit({ ...source, qty: 5, amount: 900, kind: "waived" });
  await desk.addDeposit({ ...source, qty: 7, amount: 1100, kind: "refunded", method: "cash", drawerSessionId: drawerId });
  await desk.addDeposit({ ...source, qty: 4, amount: 1300, kind: "forfeited" });
  await desk.addDeposit({ ...source, refId: otherId, qty: 6, amount: 4444, method: "cash", drawerSessionId: drawerId });

  const deposits = await voidSale(saleId);

  expect(deposits).toEqual([
    { ...toRefund(), container_type: "slim", qty: 3, amount: 15_000, method: "e_wallet" },
    { ...toRefund(), qty: 2, amount: 20_000, drawer_session_id: drawerId },
  ]);
});

test("cash goes back from the session of the deposit while it is open, not from the one of the requester", async () => {
  const ownId = await desk.addDrawer({ cashier: "multi", openedAt: "2026-06-14T00:00:00.000Z" });
  await desk.addDrawer({ cashier: "cashier" });
  const saleId = await addCreditSale(ownId);
  await desk.addDeposit({ customerId, refType: "walk_in_sale", refId: saleId, amount: 2100, method: "cash", drawerSessionId: ownId });

  const deposits = await voidSale(saleId);

  expect(deposits).toEqual([{ ...toRefund(), amount: 2100, drawer_session_id: ownId }]);
});

test("cash of a closed session goes back from the session of the requester although another is newer", async () => {
  const closedId = await desk.addDrawer({ cashier: "washer", isClosed: true });
  const requesterId = await desk.addDrawer({ cashier: "cashier", openedAt: "2026-06-14T00:00:00.000Z" });
  await desk.addDrawer({ cashier: "multi" });
  const saleId = await addCreditSale(closedId);
  await desk.addDeposit({ customerId, refType: "walk_in_sale", refId: saleId, amount: 2200, method: "cash", drawerSessionId: closedId });

  const deposits = await voidSale(saleId);

  expect(deposits).toEqual([{ ...toRefund(), amount: 2200, drawer_session_id: requesterId }]);
});

test("cash goes back without a drawer when every session is closed", async () => {
  const closedId = await desk.addDrawer({ isClosed: true });
  const saleId = await addCreditSale(closedId);
  await desk.addDeposit({ customerId, refType: "walk_in_sale", refId: saleId, amount: 2300, method: "cash", drawerSessionId: closedId });

  const deposits = await voidSale(saleId);

  expect(deposits).toEqual([{ ...toRefund(), amount: 2300 }]);
});

test("e-wallet money goes back from no drawer although one is open", async () => {
  const drawerId = await desk.addDrawer();
  const saleId = await addCreditSale(drawerId);
  await desk.addDeposit({ customerId, refType: "walk_in_sale", refId: saleId, amount: 2400, method: "e_wallet", drawerSessionId: drawerId });

  const deposits = await voidSale(saleId);

  expect(deposits).toEqual([{ ...toRefund(), amount: 2400, method: "e_wallet" }]);
});

test.each<{ name: string; status: TTripStatus; isReceived: boolean; method: TPaymentMethod; isOnTrip: boolean; isFromDrawer: boolean }>([
  { name: "an open trip", status: "open", isReceived: false, method: "cash", isOnTrip: true, isFromDrawer: false },
  { name: "a trip that came back with no cash", status: "returned", isReceived: false, method: "cash", isOnTrip: true, isFromDrawer: false },
  { name: "a received trip", status: "returned", isReceived: true, method: "cash", isOnTrip: false, isFromDrawer: true },
  { name: "an open trip in e-wallet money", status: "open", isReceived: false, method: "e_wallet", isOnTrip: true, isFromDrawer: false },
  { name: "a received trip in e-wallet money", status: "returned", isReceived: true, method: "e_wallet", isOnTrip: false, isFromDrawer: false },
])("a deposit of $name goes back to the right place", async ({ status, isReceived, method, isOnTrip, isFromDrawer }) => {
  const { db } = desk;
  const receivedId = await desk.addDrawer({ cashier: "washer", isClosed: true });
  const requesterId = await desk.addDrawer();
  const tripId = await desk.addTrip({ status, receivedDrawerId: isReceived ? receivedId : undefined });
  const deliveryId = await insertTripDelivery({ db, tripId, customerId, amount: 100 });
  await desk.addDeposit({ customerId, refType: "delivery", refId: deliveryId, amount: 2500, qty: 2, method, tripId });

  const result = await desk.request({ refType: "delivery", refId: deliveryId });

  const { deposits } = await readVoidRows({ db, voidId: result.id });

  expect(deposits).toEqual([
    { ...toRefund(), qty: 2, amount: 2500, method, trip_id: isOnTrip ? tripId : null, drawer_session_id: isFromDrawer ? requesterId : null },
  ]);
});

test("the cash a rider has to hand in goes down by the refunded deposit", async () => {
  const { db } = desk;
  const tripId = await desk.addTrip();
  const deliveryId = await insertTripDelivery({ db, tripId, customerId, amount: 100 });
  await insertTripDelivery({ db, tripId, customerId, amount: 777, paymentType: "cash" });
  await desk.addDeposit({ customerId, refType: "delivery", refId: deliveryId, amount: 1300, method: "cash", tripId });
  const before = await desk.expectedTripCash(tripId);

  await desk.request({ refType: "delivery", refId: deliveryId });

  const after = await desk.expectedTripCash(tripId);
  expect([before, after]).toEqual([2077, 777]);
});
