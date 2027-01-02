import type { TPaymentType } from "@wrs/contract/sale";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertStockEntry } from "../../support/insertStockEntry.ts";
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

const readVoid = (id: string) =>
  desk.db
    .selectFrom("voids")
    .select(["status", "amount", "requested_by", "approved_by", "decided_at", "reason"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

const readSale = (id: string) => desk.db.selectFrom("walk_in_sales").select(["voided_at"]).where("id", "=", id).executeTakeFirstOrThrow();

const addPendingSale = async ({ drawerId, amount = desk.limit }: { drawerId: string; amount?: number }) => {
  const saleId = await desk.addSale({ drawerId, amount });
  const pending = await desk.request({ refType: "walk_in_sale", refId: saleId });

  return { saleId, voidId: pending.id };
};

test("an approval applies the void at the time of the approval and names the approver", async () => {
  const { db, ids, decidedAt, limit } = desk;
  const drawerId = await desk.addDrawer({ isClosed: true });
  const customerId = await desk.addCustomer();
  const saleId = await desk.addSale({ drawerId, customerId, amount: limit });
  await desk.addMovement({ refType: "walk_in_sale", refId: saleId, type: "to_customer", from: "station", to: "customer", qty: 3, customerId });
  await insertStockEntry({ db, consumableId: desk.capId, qty: -2, refType: "walk_in_sale", refId: saleId, createdBy: ids.cashier });
  await desk.addDeposit({ customerId, refType: "walk_in_sale", refId: saleId, amount: 1500, method: "cash" });
  const pending = await desk.request({ refType: "walk_in_sale", refId: saleId });
  const other = await addPendingSale({ drawerId });

  const result = await desk.approve(pending.id);

  expect(result).toMatchObject({
    id: pending.id,
    refId: saleId,
    status: "approved",
    reason: "Wrong item",
    requestedById: ids.cashier,
    approvedById: ids.owner,
    approvedByName: "Demo Owner",
    decidedAt: decidedAt.toISOString(),
    createdAt: desk.now.toISOString(),
    refund: { amount: limit, method: "cash", drawerSessionId: null, createdBy: ids.owner },
  });

  const row = await readVoid(pending.id);
  const otherRow = await readVoid(other.voidId);
  const sale = await readSale(saleId);
  const otherSale = await readSale(other.saleId);
  const written = await readVoidRows({ db, voidId: pending.id });
  const common = { created_by: ids.owner, created_at: decidedAt };

  expect(row).toEqual({ status: "approved", amount: limit, requested_by: ids.cashier, approved_by: ids.owner, decided_at: decidedAt, reason: "Wrong item" });
  expect(otherRow).toMatchObject({ status: "pending", approved_by: null, decided_at: null });
  expect([sale.voided_at, otherSale.voided_at]).toEqual([decidedAt, null]);
  expect(written.movements).toEqual([expect.objectContaining({ from_location: "customer", to_location: "station", qty: 3, ...common })]);
  expect(written.stockEntries).toEqual([expect.objectContaining({ consumable_id: desk.capId, qty: 2, ...common })]);
  expect(written.deposits).toEqual([expect.objectContaining({ amount: 1500, kind: "refunded", ...common })]);
  expect(written.refunds).toEqual([expect.objectContaining({ amount: limit, drawer_session_id: null, ...common })]);
});

test("a drawer that closes before the approval gives a refund from another open drawer", async () => {
  const { db, limit } = desk;
  const drawerId = await desk.addDrawer({ cashier: "cashier" });
  const { voidId } = await addPendingSale({ drawerId });
  await desk.closeDrawer(drawerId);
  const otherId = await desk.addDrawer({ cashier: "multi" });

  await desk.approve(voidId);

  const { refunds } = await readVoidRows({ db, voidId });
  expect(refunds).toEqual([expect.objectContaining({ amount: limit, drawer_session_id: otherId })]);
});

test("a trip that is received before the approval gives a refund row and containers that go back to the station", async () => {
  const { db, ids, limit } = desk;
  const requesterId = await desk.addDrawer({ cashier: "cashier" });
  const customerId = await desk.addCustomer();
  const tripId = await desk.addTrip();
  const deliveryId = await insertTripDelivery({ db, tripId, customerId, amount: limit, paymentType: "cash" });

  await desk.addMovement({
    refType: "delivery",
    refId: deliveryId,
    type: "to_customer",
    from: "rider",
    to: "customer",
    qty: 3,
    riderId: ids.rider1,
    customerId,
  });

  const pending = await desk.request({ refType: "delivery", refId: deliveryId });
  await db.updateTable("trips").set({ status: "returned", received_drawer_session_id: requesterId }).where("id", "=", tripId).execute();

  await desk.approve(pending.id);

  const written = await readVoidRows({ db, voidId: pending.id });
  expect(written.refunds).toEqual([expect.objectContaining({ amount: limit, drawer_session_id: requesterId })]);
  expect(written.movements).toEqual([expect.objectContaining({ from_location: "customer", to_location: "station", rider_id: null })]);
});

test("the limit is not read at approval", async () => {
  const drawerId = await desk.addDrawer();
  const { voidId } = await addPendingSale({ drawerId });
  await desk.db.deleteFrom("settings").where("key", "=", "void.approvalThreshold").execute();

  const result = await desk.approve(voidId);

  expect(result.status).toBe("approved");
});

test("a sale that changed its amount keeps the amount of the void and refunds the new one", async () => {
  const { db, limit } = desk;
  const drawerId = await desk.addDrawer({ isClosed: true });
  const { saleId, voidId } = await addPendingSale({ drawerId });
  await db.updateTable("walk_in_sales").set({ amount: 33_333 }).where("id", "=", saleId).execute();

  const result = await desk.approve(voidId);

  const row = await readVoid(voidId);
  expect([result.amount, row.amount]).toEqual([limit, limit]);
  expect(result.refund?.amount).toBe(33_333);
});

test.each<{ paymentType: TPaymentType; refund: object | null }>([
  { paymentType: "credit", refund: null },
  { paymentType: "e_wallet", refund: { method: "e_wallet", drawerSessionId: null } },
])("a sale that became $paymentType before the approval is refunded as that", async ({ paymentType, refund }) => {
  const closedId = await desk.addDrawer({ cashier: "washer", isClosed: true });
  await desk.addDrawer();
  const { saleId, voidId } = await addPendingSale({ drawerId: closedId });
  await desk.db.updateTable("walk_in_sales").set({ payment_type: paymentType }).where("id", "=", saleId).execute();

  const result = await desk.approve(voidId);

  expect(result.refund).toEqual(refund === null ? null : expect.objectContaining(refund));
});
