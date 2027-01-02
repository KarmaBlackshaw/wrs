import { randomUUID } from "node:crypto";
import type { TPaymentMethod, TPaymentSource } from "@wrs/contract/payment";
import type { TTripStatus } from "@wrs/contract/trip";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertPayment } from "../../support/insertPayment.ts";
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
  await insertCreditAdjustment({ db: desk.db, customerId, amount: 1000, createdAt: desk.now.toISOString() });
});

afterAll(async () => {
  await desk.close();
});

type TAddPaymentOptions = { amount: number; method?: TPaymentMethod; source?: TPaymentSource; drawerSessionId?: string; tripId?: string };

const addPayment = async ({ amount, method = "cash", source = "drawer", drawerSessionId, tripId }: TAddPaymentOptions) => {
  const id = randomUUID();
  const { db, now, ids } = desk;
  await insertPayment({ db, id, customerId, amount, createdAt: now.toISOString(), method, source, drawerSessionId, tripId, collectedBy: ids.owner });

  return id;
};

const voidPayment = async (paymentId: string) => {
  const result = await desk.request({ refType: "payment", refId: paymentId, isThresholdBypassed: true });
  const { refunds } = await readVoidRows({ db: desk.db, voidId: result.id });

  return { result, refunds };
};

const readVoidedAt = async (id: string) => {
  const payment = await desk.db.selectFrom("payments").select("voided_at").where("id", "=", id).executeTakeFirstOrThrow();

  return payment.voided_at;
};

test("a voided payment is marked, and the customer owes it again", async () => {
  const drawerId = await desk.addDrawer();
  const paymentId = await addPayment({ amount: 400, drawerSessionId: drawerId });
  const otherId = await addPayment({ amount: 100, drawerSessionId: drawerId });
  const before = await desk.creditBalance(customerId);

  const { result } = await voidPayment(paymentId);

  const after = await desk.creditBalance(customerId);
  const voidedAt = await readVoidedAt(paymentId);
  const otherVoidedAt = await readVoidedAt(otherId);
  expect(result).toMatchObject({ refType: "payment", refId: paymentId, amount: 400, status: "approved", summary: "Lita Ramos · payment" });
  expect([before, after]).toEqual([500, 900]);
  expect([voidedAt, otherVoidedAt]).toEqual([desk.now, null]);
});

test.each<{ method: TPaymentMethod }>([{ method: "cash" }, { method: "e_wallet" }])(
  "a $method payment of an open drawer gives no refund row",
  async ({ method }) => {
    const drawerId = await desk.addDrawer({ openingCash: 1000 });
    const paymentId = await addPayment({ amount: 300, method, drawerSessionId: drawerId });
    const before = await desk.expectedCash(drawerId);

    const { refunds } = await voidPayment(paymentId);

    const after = await desk.expectedCash(drawerId);
    expect(refunds).toEqual([]);
    expect([before, after]).toEqual([method === "cash" ? 1300 : 1000, 1000]);
  }
);

test.each<{ method: TPaymentMethod; isFromDrawer: boolean }>([
  { method: "cash", isFromDrawer: true },
  { method: "e_wallet", isFromDrawer: false },
])("a $method payment of a closed drawer gives a refund row", async ({ method, isFromDrawer }) => {
  const closedId = await desk.addDrawer({ cashier: "washer", isClosed: true });
  const requesterId = await desk.addDrawer();
  const paymentId = await addPayment({ amount: 301, method, drawerSessionId: closedId });

  const { refunds } = await voidPayment(paymentId);

  expect(refunds).toEqual([expect.objectContaining({ amount: 301, method, drawer_session_id: isFromDrawer ? requesterId : null })]);
});

test("a payment of a trip that is not received gives no row and the rider hands in less", async () => {
  await desk.addDrawer();
  const tripId = await desk.addTrip();
  const paymentId = await addPayment({ amount: 302, source: "trip", tripId });
  const before = await desk.expectedTripCash(tripId);

  const { refunds } = await voidPayment(paymentId);

  const after = await desk.expectedTripCash(tripId);
  expect(refunds).toEqual([]);
  expect([before, after]).toEqual([302, 0]);
});

test.each<{ method: TPaymentMethod; status: TTripStatus; isFromDrawer: boolean }>([
  { method: "cash", status: "returned", isFromDrawer: true },
  { method: "e_wallet", status: "reconciled", isFromDrawer: false },
])("a $method payment of a received trip gives a refund row", async ({ method, status, isFromDrawer }) => {
  const receivedId = await desk.addDrawer({ cashier: "multi" });
  const requesterId = await desk.addDrawer({ cashier: "cashier" });
  const tripId = await desk.addTrip({ status, receivedDrawerId: receivedId });
  const paymentId = await addPayment({ amount: 303, method, source: "trip", tripId });

  const { refunds } = await voidPayment(paymentId);

  expect(refunds).toEqual([expect.objectContaining({ amount: 303, method, drawer_session_id: isFromDrawer ? requesterId : null })]);
});

test("a payment taken by the owner without a drawer gives no row", async () => {
  await desk.addDrawer();
  const paymentId = await addPayment({ amount: 304, source: "owner" });

  const { refunds } = await voidPayment(paymentId);

  const voidedAt = await readVoidedAt(paymentId);
  expect(refunds).toEqual([]);
  expect(voidedAt).toEqual(desk.now);
});

test("a payment void at the limit waits and an approval applies it", async () => {
  await insertCreditAdjustment({ db: desk.db, customerId, amount: desk.limit, createdAt: desk.now.toISOString() });
  const closedId = await desk.addDrawer({ isClosed: true });
  const paymentId = await addPayment({ amount: desk.limit, drawerSessionId: closedId });
  const pending = await desk.request({ refType: "payment", refId: paymentId });
  const pendingVoidedAt = await readVoidedAt(paymentId);

  const result = await desk.approve(pending.id);

  const voidedAt = await readVoidedAt(paymentId);
  expect([pending.status, pendingVoidedAt]).toEqual(["pending", null]);
  expect(result).toMatchObject({ status: "approved", refund: { amount: desk.limit, drawerSessionId: null } });
  expect(voidedAt).toEqual(desk.decidedAt);
});

test("a void of an unknown payment or a voided one is refused", async () => {
  const paymentId = await addPayment({ amount: 305, source: "owner" });
  await voidPayment(paymentId);

  const unknown = desk.request({ refType: "payment", refId: randomUUID(), isThresholdBypassed: true });
  await expect(unknown).rejects.toMatchObject({ statusCode: 422, body: { code: "reference.not_found", details: { field: "refId" } } });

  const again = desk.request({ refType: "payment", refId: paymentId, isThresholdBypassed: true });
  await expect(again).rejects.toMatchObject({ statusCode: 409, body: { code: "void.already_voided" } });
});
