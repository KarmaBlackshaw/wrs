import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { insertStockEntry } from "../../support/insertStockEntry.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openVoidDesk } from "../../support/openVoidDesk.ts";
import { readVoidRows } from "../../support/readVoidRows.ts";
import { voidSnapshot } from "../../support/voidSnapshot.ts";

const NOT_SET = {
  statusCode: 422,
  body: { code: "setting.not_set", message: "Setting void.approvalThreshold is not set.", details: { key: "void.approvalThreshold" } },
};

let desk: Awaited<ReturnType<typeof openVoidDesk>>;
let drawerId: string;

beforeAll(async () => {
  desk = await openVoidDesk();
});

beforeEach(async () => {
  await desk.reset();
  drawerId = await desk.addDrawer();
});

afterAll(async () => {
  await desk.close();
});

const readVoidedAt = async (saleId: string) => {
  const sale = await desk.db.selectFrom("walk_in_sales").select("voided_at").where("id", "=", saleId).executeTakeFirstOrThrow();

  return sale.voided_at;
};

const readVoids = (refId: string) =>
  desk.db
    .selectFrom("voids")
    .select(["ref_type", "ref_id", "amount", "reason", "requested_by", "status", "approved_by", "decided_at", "decision_reason"])
    .where("ref_id", "=", refId)
    .execute();

const addFullRecord = async () => {
  const { db, ids } = desk;
  const closedId = await desk.addDrawer({ cashier: "multi", isClosed: true });
  const customerId = await desk.addCustomer();
  const saleId = await desk.addSale({ drawerId: closedId, customerId, amount: desk.limit });
  await desk.addMovement({ refType: "walk_in_sale", refId: saleId, type: "to_customer", from: "station", to: "customer", qty: 3, customerId });
  await insertStockEntry({ db, consumableId: desk.capId, qty: -2, refType: "walk_in_sale", refId: saleId, createdBy: ids.cashier });
  await desk.addDeposit({ customerId, refType: "walk_in_sale", refId: saleId, amount: 20_000, method: "cash" });

  return saleId;
};

test("one below the limit is applied at once and decided by the caller", async () => {
  const { ids, now, limit } = desk;
  const amount = limit - 1;
  const saleId = await desk.addSale({ drawerId, amount });
  const otherId = await desk.addSale({ drawerId, amount: 111 });

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });

  expect(result).toEqual({
    id: result.id,
    refType: "walk_in_sale",
    refId: saleId,
    amount,
    summary: "",
    reason: "Wrong item",
    requestedById: ids.cashier,
    requestedByName: "Ligaya Santos",
    status: "approved",
    approvedById: ids.cashier,
    approvedByName: "Ligaya Santos",
    decidedAt: now.toISOString(),
    decisionReason: null,
    refund: null,
    createdAt: now.toISOString(),
    updatedAt: expect.any(String),
  });

  const rows = await readVoids(saleId);
  const voidedAt = await readVoidedAt(saleId);
  const otherVoidedAt = await readVoidedAt(otherId);

  expect(rows).toEqual([
    {
      ref_type: "walk_in_sale",
      ref_id: saleId,
      amount,
      reason: "Wrong item",
      requested_by: ids.cashier,
      status: "approved",
      approved_by: ids.cashier,
      decided_at: now,
      decision_reason: null,
    },
  ]);

  expect([voidedAt, otherVoidedAt]).toEqual([now, null]);
});

test.each([
  { name: "exactly at", over: 0 },
  { name: "one above", over: 1 },
])("$name the limit is pending and writes nothing but the void", async ({ over }) => {
  const { db, ids, limit } = desk;
  const saleId = await addFullRecord();

  await db
    .updateTable("walk_in_sales")
    .set({ amount: limit + over })
    .where("id", "=", saleId)
    .execute();

  const before = await voidSnapshot(db);

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });

  const after = await voidSnapshot(db);
  const rows = await readVoids(saleId);
  expect(result).toMatchObject({ status: "pending", amount: limit + over, approvedById: null, approvedByName: null, decidedAt: null, refund: null });
  expect(rows).toEqual([expect.objectContaining({ amount: limit + over, requested_by: ids.cashier, status: "pending", approved_by: null, decided_at: null })]);
  expect(after).toEqual(before);
});

test("a new limit counts from its exact start moment and not one millisecond before", async () => {
  const { db, now } = desk;
  await insertSetting({ db, key: "void.approvalThreshold", value: 1000, effectiveFrom: now.toISOString() });
  const earlierId = await desk.addSale({ drawerId, amount: 5000 });
  const atStartId = await desk.addSale({ drawerId, amount: 5001 });

  const earlier = await desk.request({ refType: "walk_in_sale", refId: earlierId, now: new Date(now.getTime() - 1) });
  const atStart = await desk.request({ refType: "walk_in_sale", refId: atStartId });

  expect([earlier.status, atStart.status]).toEqual(["approved", "pending"]);
});

test("a limit that starts later is ignored", async () => {
  const { db, now, limit } = desk;
  const later = new Date(now.getTime() + 1);
  await insertSetting({ db, key: "void.approvalThreshold", value: 100_000, effectiveFrom: later.toISOString() });
  const saleId = await desk.addSale({ drawerId, amount: limit + 7 });

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });

  expect(result.status).toBe("pending");
});

test.each([
  { name: "a plain request", isThresholdBypassed: false },
  { name: "a request that passes by the limit", isThresholdBypassed: true },
])("without a limit $name is refused and writes nothing", async ({ isThresholdBypassed }) => {
  const { db } = desk;
  const saleId = await desk.addSale({ drawerId, amount: 100 });
  await db.deleteFrom("settings").where("key", "=", "void.approvalThreshold").execute();

  const call = desk.request({ refType: "walk_in_sale", refId: saleId, isThresholdBypassed });

  await expect(call).rejects.toMatchObject(NOT_SET);
  const rows = await readVoids(saleId);
  const voidedAt = await readVoidedAt(saleId);
  expect([rows, voidedAt]).toEqual([[], null]);
});

test("a request that passes by the limit is applied above it", async () => {
  const { ids, now, limit } = desk;
  const saleId = await desk.addSale({ drawerId, amount: limit + 1 });

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId, isThresholdBypassed: true });

  const voidedAt = await readVoidedAt(saleId);
  expect(result).toMatchObject({ status: "approved", approvedById: ids.cashier, decidedAt: now.toISOString() });
  expect(voidedAt).toEqual(now);
});

test("a void of a delivery marks that delivery only", async () => {
  const { db, now } = desk;
  const customerId = await desk.addCustomer();
  const tripId = await desk.addTrip();
  const deliveryId = await insertTripDelivery({ db, tripId, customerId, amount: 120 });
  const otherId = await insertTripDelivery({ db, tripId, customerId, amount: 130 });

  const result = await desk.request({ refType: "delivery", refId: deliveryId });

  const rows = await db.selectFrom("deliveries").select(["id", "voided_at"]).where("trip_id", "=", tripId).execute();
  expect(result).toMatchObject({ refType: "delivery", refId: deliveryId, amount: 120, status: "approved" });

  expect(rows).toEqual(
    expect.arrayContaining([
      { id: deliveryId, voided_at: now },
      { id: otherId, voided_at: null },
    ])
  );
});

test("each stock row of the record comes back once with the sign turned and three decimals", async () => {
  const { db, ids, now } = desk;
  const saleId = await desk.addSale({ drawerId, amount: 100 });
  const otherId = await desk.addSale({ drawerId, amount: 101 });
  const source = { db, refType: "walk_in_sale", createdBy: ids.owner };
  await insertStockEntry({ ...source, consumableId: desk.capId, qty: -2, refId: saleId });
  await insertStockEntry({ ...source, consumableId: desk.labelId, qty: -0.125, refId: saleId });
  await insertStockEntry({ ...source, consumableId: desk.labelId, qty: -0.375, refId: saleId });
  await insertStockEntry({ ...source, consumableId: desk.capId, qty: 0.5, refId: saleId });
  await insertStockEntry({ ...source, consumableId: desk.capId, qty: -9, refId: otherId });

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });

  const { stockEntries } = await readVoidRows({ db, voidId: result.id });
  const common = { kind: "void", reason: null, created_by: ids.cashier, created_at: now };

  expect(stockEntries).toEqual([
    { ...common, consumable_id: desk.capId, qty: -0.5 },
    { ...common, consumable_id: desk.labelId, qty: 0.125 },
    { ...common, consumable_id: desk.labelId, qty: 0.375 },
    { ...common, consumable_id: desk.capId, qty: 2 },
  ]);
});

test("a cashier voids the sale of another cashier", async () => {
  const otherDrawerId = await desk.addDrawer({ cashier: "multi" });
  const saleId = await desk.addSale({ drawerId: otherDrawerId, amount: 100 });

  const result = await desk.request({ refType: "walk_in_sale", refId: saleId, as: "cashier" });

  const voidedAt = await readVoidedAt(saleId);
  expect(result).toMatchObject({ status: "approved", requestedById: desk.ids.cashier });
  expect(voidedAt).toEqual(desk.now);
});

test.each([
  { name: "in full", paid: 900, balance: 0 },
  { name: "in part", paid: 400, balance: 500 },
])("after a void of a credit sale paid $name the balance goes below zero by what was paid", async ({ paid, balance }) => {
  const { db, ids, now } = desk;
  const customerId = await desk.addCustomer();
  const saleId = await desk.addSale({ drawerId, customerId, amount: 900, paymentType: "credit" });
  await insertPayment({ db, customerId, amount: paid, createdAt: now.toISOString(), method: "cash", collectedBy: ids.owner });
  const before = await desk.creditBalance(customerId);

  await desk.request({ refType: "walk_in_sale", refId: saleId });

  const after = await desk.creditBalance(customerId);
  expect([before, after]).toEqual([balance, -paid]);
});
