import { randomUUID } from "node:crypto";
import type { TPaymentType } from "@wrs/contract/sale";
import type { TTripStatus } from "@wrs/contract/trip";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openVoidDesk } from "../../support/openVoidDesk.ts";
import { readVoidRows } from "../../support/readVoidRows.ts";

let desk: Awaited<ReturnType<typeof openVoidDesk>>;

beforeAll(async () => {
  desk = await openVoidDesk();
});

beforeEach(async () => {
  await desk.reset();
});

afterAll(async () => {
  await desk.close();
});

const toRow = ({ amount, drawerId, method = "cash" }: { amount: number; drawerId: string | null; method?: "cash" | "e_wallet" }) => ({
  amount,
  method,
  drawer_session_id: drawerId,
  created_by: desk.ids.cashier,
  created_at: desk.now,
});

const addClosedSale = async (amount: number, paymentType: TPaymentType = "cash") => {
  const closedId = await desk.addDrawer({ cashier: "washer", isClosed: true });
  const saleId = await desk.addSale({ drawerId: closedId, amount, paymentType });

  return saleId;
};

const voidRefunds = async (saleId: string) => {
  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });
  const { refunds } = await readVoidRows({ db: desk.db, voidId: result.id });

  return { result, refunds };
};

test("an open drawer of the sale gives no refund row and its expected cash drops", async () => {
  const drawerId = await desk.addDrawer({ openingCash: 1000 });
  const saleId = await desk.addSale({ drawerId, amount: 700 });
  const before = await desk.expectedCash(drawerId);

  const { result, refunds } = await voidRefunds(saleId);

  const after = await desk.expectedCash(drawerId);
  expect([result.refund, refunds]).toEqual([null, []]);
  expect([before, after]).toEqual([1700, 1000]);
});

test("a closed drawer of the sale gives a refund row from the open drawer of the requester", async () => {
  const requesterId = await desk.addDrawer({ openingCash: 5000 });
  const saleId = await addClosedSale(701);

  const { result, refunds } = await voidRefunds(saleId);

  const expected = await desk.expectedCash(requesterId);
  expect(refunds).toEqual([toRow({ amount: 701, drawerId: requesterId })]);

  expect(result.refund).toMatchObject({
    voidId: result.id,
    amount: 701,
    method: "cash",
    drawerSessionId: requesterId,
    createdBy: desk.ids.cashier,
    createdByName: "Ligaya Santos",
    createdAt: desk.now.toISOString(),
  });

  expect(expected).toBe(5000 - 701);
});

test("the requester's drawer is used although a newer one of another cashier is open", async () => {
  const requesterId = await desk.addDrawer({ cashier: "cashier", openedAt: "2026-06-14T00:00:00.000Z" });
  await desk.addDrawer({ cashier: "multi" });
  const saleId = await addClosedSale(702);

  const { refunds } = await voidRefunds(saleId);

  expect(refunds).toEqual([toRow({ amount: 702, drawerId: requesterId })]);
});

test.each([
  { name: "entered first", isNewerFirst: true },
  { name: "entered last", isNewerFirst: false },
])("without a drawer of the requester the newest open one is used, $name", async ({ isNewerFirst }) => {
  const older = { cashier: "cashier" as const, openedAt: "2026-06-14T00:00:00.000Z" };
  const newer = { cashier: "multi" as const, openedAt: "2026-06-15T00:00:00.000Z", id: randomUUID() };

  for (const drawer of isNewerFirst ? [newer, older] : [older, newer]) {
    await desk.addDrawer(drawer);
  }

  const saleId = await addClosedSale(703);

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId, as: "owner" });

  expect(result.refund?.drawerSessionId).toBe(newer.id);
});

test("two open drawers of the same moment are taken by id", async () => {
  const lowId = "00000000-0000-4000-8000-000000000001";
  const highId = "ffffffff-ffff-4fff-bfff-fffffffffff1";
  await desk.addDrawer({ cashier: "multi", id: highId });
  await desk.addDrawer({ cashier: "cashier", id: lowId });
  const saleId = await addClosedSale(704);

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId, as: "owner" });

  expect(result.refund?.drawerSessionId).toBe(lowId);
});

test("without an open drawer the refund row has no drawer", async () => {
  const saleId = await addClosedSale(705);

  const { refunds } = await voidRefunds(saleId);

  expect(refunds).toEqual([toRow({ amount: 705, drawerId: null })]);
});

test("e-wallet money of a closed drawer gives a row without a drawer although one is open", async () => {
  await desk.addDrawer();
  const saleId = await addClosedSale(706, "e_wallet");

  const { refunds } = await voidRefunds(saleId);

  expect(refunds).toEqual([toRow({ amount: 706, drawerId: null, method: "e_wallet" })]);
});

test("e-wallet money of an open drawer gives no row", async () => {
  const drawerId = await desk.addDrawer();
  const saleId = await desk.addSale({ drawerId, amount: 707, paymentType: "e_wallet" });

  const { refunds } = await voidRefunds(saleId);

  expect(refunds).toEqual([]);
});

test.each([
  { name: "a credit sale", amount: 708, paymentType: "credit" as const },
  { name: "a cash sale of nothing", amount: 0, paymentType: "cash" as const },
])("$name gives no row", async ({ amount, paymentType }) => {
  await desk.addDrawer();
  const saleId = await addClosedSale(amount, paymentType);

  const { result, refunds } = await voidRefunds(saleId);

  expect([result.refund, refunds]).toEqual([null, []]);
});

const voidDelivery = async ({
  status,
  receivedDrawerId,
  paymentType = "cash",
}: {
  status: TTripStatus;
  receivedDrawerId?: string;
  paymentType?: TPaymentType;
}) => {
  const { db } = desk;
  const customerId = await desk.addCustomer();
  const tripId = await desk.addTrip({ status, receivedDrawerId });
  const deliveryId = await insertTripDelivery({ db, tripId, customerId, amount: 800, paymentType });

  const result = await desk.request({ refType: "delivery", refId: deliveryId });
  const { refunds } = await readVoidRows({ db, voidId: result.id });

  return refunds;
};

test.each<{ status: TTripStatus }>([{ status: "open" }, { status: "returned" }])(
  "a delivery of a $status trip without a received session gives no row",
  async ({ status }) => {
    await desk.addDrawer();

    const refunds = await voidDelivery({ status });

    expect(refunds).toEqual([]);
  }
);

test("a delivery of a trip received in a drawer that is still open gives a row from the requester's drawer", async () => {
  const receivedId = await desk.addDrawer({ cashier: "multi" });
  const requesterId = await desk.addDrawer({ cashier: "cashier" });

  const refunds = await voidDelivery({ status: "returned", receivedDrawerId: receivedId });

  expect(refunds).toEqual([toRow({ amount: 800, drawerId: requesterId })]);
});

test("an e-wallet delivery of a received trip gives a row without a drawer", async () => {
  const receivedId = await desk.addDrawer({ cashier: "multi" });

  const refunds = await voidDelivery({ status: "returned", receivedDrawerId: receivedId, paymentType: "e_wallet" });

  expect(refunds).toEqual([toRow({ amount: 800, drawerId: null, method: "e_wallet" })]);
});

test("the money comes from the drawer of the one who asked and the row names the one who approved", async () => {
  const { db, ids, limit } = desk;
  const requesterId = await desk.addDrawer({ cashier: "cashier", openedAt: "2026-06-14T00:00:00.000Z" });
  await desk.addDrawer({ cashier: "owner" });
  const saleId = await addClosedSale(limit);
  const pending = await desk.request({ refType: "walk_in_sale", refId: saleId, as: "cashier" });

  await desk.approve(pending.id);

  const { refunds } = await readVoidRows({ db, voidId: pending.id });
  expect(refunds).toEqual([{ ...toRow({ amount: limit, drawerId: requesterId }), created_by: ids.owner, created_at: desk.decidedAt }]);
});
