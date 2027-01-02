import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { readVoid } from "../../../../domain/void/readVoid.ts";
import { selectVoids } from "../../../../domain/void/selectVoids.ts";
import { toVoid } from "../../../../domain/void/toVoid.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openVoidDesk } from "../../support/openVoidDesk.ts";
import { runHandler } from "../../support/runHandler.ts";

const APPLE_ID = randomUUID();
const BANANA_ID = randomUUID();
const TWIN_LOW_ID = "00000000-0000-4000-8000-0000000000a1";
const TWIN_HIGH_ID = "ffffffff-ffff-4fff-bfff-ffffffffffa1";

let desk: Awaited<ReturnType<typeof openVoidDesk>>;
let drawerId: string;
let customerId: string;

beforeAll(async () => {
  desk = await openVoidDesk();
  const { db } = desk;
  await insertProduct({ db, id: BANANA_ID, name: "Banana" });
  await insertProduct({ db, id: APPLE_ID, name: "apple" });
  await insertProduct({ db, id: TWIN_HIGH_ID, name: "Twin" });
  await insertProduct({ db, id: TWIN_LOW_ID, name: "Twin" });
});

beforeEach(async () => {
  await desk.reset();
  drawerId = await desk.addDrawer({ isClosed: true });
  customerId = await desk.addCustomer();
});

afterAll(async () => {
  await desk.close();
});

const addLines = (saleId: string, lines: readonly { productId: string; qty: number }[]) =>
  desk.db
    .insertInto("walk_in_sale_lines")
    .values(lines.map(({ productId, qty }) => ({ sale_id: saleId, product_id: productId, qty, unit_price: 10 })))
    .execute();

const addSaleWithLines = async ({ buyerId, lines }: { buyerId?: string; lines: readonly { productId: string; qty: number }[] }) => {
  const saleId = await desk.addSale({ drawerId, customerId: buyerId, amount: 100 });
  await addLines(saleId, lines);

  return saleId;
};

const readSummary = async (refType: "walk_in_sale" | "delivery" | "payment", refId: string) => {
  const result = await desk.request({ refType, refId, isThresholdBypassed: true });

  return result.summary;
};

test("the lines of a sale are ordered by name and then by id", async () => {
  const saleId = await addSaleWithLines({
    buyerId: customerId,
    lines: [
      { productId: BANANA_ID, qty: 2 },
      { productId: TWIN_HIGH_ID, qty: 5 },
      { productId: APPLE_ID, qty: 1 },
      { productId: TWIN_LOW_ID, qty: 4 },
    ],
  });

  const summary = await readSummary("walk_in_sale", saleId);

  expect(summary).toBe("Lita Ramos · 1× apple, 2× Banana, 4× Twin, 5× Twin");
});

test("a sale without a customer is a walk-in", async () => {
  const saleId = await addSaleWithLines({ lines: [{ productId: APPLE_ID, qty: 6 }] });

  const summary = await readSummary("walk_in_sale", saleId);

  expect(summary).toBe("Walk-in · 6× apple");
});

test("a sale without lines has no summary", async () => {
  const saleId = await desk.addSale({ drawerId, customerId, amount: 100 });

  const summary = await readSummary("walk_in_sale", saleId);

  expect(summary).toBe("");
});

test("a delivery shows its customer and lines", async () => {
  const tripId = await desk.addTrip();
  const deliveryId = await insertTripDelivery({ db: desk.db, tripId, customerId, amount: 100, lines: [{ productId: APPLE_ID, qty: 3, unitPrice: 10 }] });

  const summary = await readSummary("delivery", deliveryId);

  expect(summary).toBe("Lita Ramos · 3× apple");
});

test("a payment shows its customer", async () => {
  const paymentId = randomUUID();
  await insertPayment({ db: desk.db, id: paymentId, customerId, amount: 100, createdAt: desk.now.toISOString(), method: "cash" });

  const summary = await readSummary("payment", paymentId);

  expect(summary).toBe("Lita Ramos · payment");
});

test("a void whose record is gone has no summary", async () => {
  const saleId = await addSaleWithLines({ buyerId: customerId, lines: [{ productId: APPLE_ID, qty: 7 }] });
  const applied = await desk.request({ refType: "walk_in_sale", refId: saleId });
  await desk.db.deleteFrom("walk_in_sale_lines").where("sale_id", "=", saleId).execute();
  await desk.db.deleteFrom("walk_in_sales").where("id", "=", saleId).execute();

  const result = await runHandler({ db: desk.db, actorId: desk.ids.owner, run: ({ trx }) => readVoid(trx, applied.id) });

  expect(result.summary).toBe("");
});

test("several voids are read together, each with its own refund or none", async () => {
  const { db, ids, now } = desk;
  const refundedId = await addSaleWithLines({ lines: [{ productId: APPLE_ID, qty: 1 }] });
  const secondId = await desk.addSale({ drawerId, amount: 222 });
  const openId = await desk.addDrawer();
  const openSaleId = await desk.addSale({ drawerId: openId, amount: 333 });
  const first = await desk.request({ refType: "walk_in_sale", refId: refundedId });
  const second = await desk.request({ refType: "walk_in_sale", refId: secondId, now: new Date(now.getTime() + 1) });
  const third = await desk.request({ refType: "walk_in_sale", refId: openSaleId, now: new Date(now.getTime() + 2) });

  const voids = await runHandler({
    db,
    actorId: ids.owner,
    run: async ({ trx }) => {
      const rows = await selectVoids(trx).where("v.id", "in", [first.id, second.id, third.id]).orderBy("v.created_at").orderBy("v.id").execute();

      return rows.map(toVoid);
    },
  });

  expect(voids).toEqual([first, second, third]);

  expect(voids.map(({ refund }) => refund && [refund.voidId, refund.amount, refund.createdByName, refund.createdAt])).toEqual([
    [first.id, 100, "Ligaya Santos", now.toISOString()],
    [second.id, 222, "Ligaya Santos", new Date(now.getTime() + 1).toISOString()],
    null,
  ]);
});

test("with two refund rows the earliest one is shown", async () => {
  const { db, ids } = desk;
  const saleId = await desk.addSale({ drawerId, amount: 100 });
  const result = await desk.request({ refType: "walk_in_sale", refId: saleId });

  await db
    .insertInto("void_refunds")
    .values([
      { id: randomUUID(), void_id: result.id, amount: 51, method: "cash", created_by: ids.owner, created_at: "2026-06-15T05:00:00.000Z" },
      { id: randomUUID(), void_id: result.id, amount: 52, method: "cash", created_by: ids.owner, created_at: "2026-06-15T03:00:00.000Z" },
    ])
    .execute();

  const read = await runHandler({ db, actorId: ids.owner, run: ({ trx }) => readVoid(trx, result.id) });

  expect(read.refund).toMatchObject({ amount: 52, createdByName: "Demo Owner", createdAt: "2026-06-15T03:00:00.000Z", drawerSessionId: null });
});

test("an unknown void is not found", async () => {
  const call = runHandler({ db: desk.db, actorId: desk.ids.owner, run: ({ trx }) => readVoid(trx, randomUUID()) });

  await expect(call).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Void not found." } });
});
