import type { TWalkInSaleBody } from "@wrs/contract/sale";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createWalkInSale } from "../../../../domain/walkInSale/createWalkInSale.ts";
import { addDepositInsertFailure } from "../../support/addDepositInsertFailure.ts";
import { addStockInsertFailure } from "../../support/addStockInsertFailure.ts";
import { countCounterRows } from "../../support/countCounterRows.ts";
import { fillStation } from "../../support/fillStation.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postRpc } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { runHandler } from "../../support/runHandler.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

const NOW = new Date("2026-06-30T17:00:00.123Z");

let counter: Awaited<ReturnType<typeof openCounter>>;
let drawers: Awaited<ReturnType<typeof resetCounter>>;

const sell = (body: object) => postRpc({ app: counter.app, cookies: counter.owner.cookies, fn: "create_walk_in_sale", payload: { body } });

const sellNow = (body: TWalkInSaleBody) => runHandler({ db: counter.db, actorId: counter.owner.id, now: NOW, run: (ctx) => createWalkInSale(ctx, { body }) });

const readDeposits = (saleId: string) =>
  counter.db
    .selectFrom("deposit_entries")
    .select(["customer_id", "container_type", "qty", "amount", "kind", "method", "drawer_session_id", "trip_id", "ref_type", "created_by", "created_at"])
    .where("ref_id", "=", saleId)
    .orderBy("container_type")
    .execute();

const toFullBody = (customerId: string): TWalkInSaleBody => ({
  customerId,
  paymentType: "cash",
  lines: [toSaleLine(counter.roundId, { qty: 4, borrowed: 3, returned: 2 }), toSaleLine(counter.boxId, { qty: 2 })],
  deposit: { method: "e_wallet", lines: [{ containerType: "round", qty: 1, amount: 20_000 }] },
});

beforeAll(async () => {
  counter = await openCounter();
});

beforeEach(async () => {
  drawers = await resetCounter(counter);
});

afterAll(async () => {
  await counter.close();
});

test("a sale stores its header and its lines at the call time in the drawer of the caller", async () => {
  const { db, roundId, boxId } = counter;
  const customerId = await insertBuyer({ db });
  await fillStation({ db, containerType: "round", full: 3 });

  const sale = await sellNow(toFullBody(customerId));

  const header = await db
    .selectFrom("walk_in_sales")
    .select(["drawer_session_id", "customer_id", "amount", "payment_type", "voided_at", "created_at"])
    .where("id", "=", sale.id)
    .executeTakeFirstOrThrow();

  const lines = await db
    .selectFrom("walk_in_sale_lines")
    .select(["product_id", "qty", "unit_price", "borrowed", "returned"])
    .where("sale_id", "=", sale.id)
    .orderBy("unit_price")
    .execute();

  expect(header).toEqual({
    drawer_session_id: drawers.ownerDrawerId,
    customer_id: customerId,
    amount: 4 * 3500 + 2 * 1000,
    payment_type: "cash",
    voided_at: null,
    created_at: NOW,
  });

  expect(lines).toEqual([
    { product_id: boxId, qty: 2, unit_price: 1000, borrowed: 0, returned: 0 },
    { product_id: roundId, qty: 4, unit_price: 3500, borrowed: 3, returned: 2 },
  ]);
});

test("a sale moves the returned containers empty to the station and the lent ones full to the customer", async () => {
  const { db, owner } = counter;
  const customerId = await insertBuyer({ db });
  await fillStation({ db, containerType: "round", full: 2 });

  const sale = await sellNow(toFullBody(customerId));

  const movements = await db
    .selectFrom("container_movements")
    .select(["type", "qty", "full", "from_location", "to_location", "customer_id", "container_type", "ref_type", "rider_id", "created_by", "created_at"])
    .where("ref_id", "=", sale.id)
    .orderBy("type", "desc")
    .execute();

  const common = { container_type: "round", ref_type: "walk_in_sale", rider_id: null, created_by: owner.id, created_at: NOW };
  expect(movements).toHaveLength(3);

  expect(movements).toEqual(
    expect.arrayContaining([
      { ...common, type: "returned", qty: 2, full: false, from_location: "customer", to_location: "station", customer_id: customerId },
      { ...common, type: "filled", qty: 1, full: true, from_location: "station", to_location: "station", customer_id: null },
      { ...common, type: "to_customer", qty: 3, full: true, from_location: "station", to_location: "customer", customer_id: customerId },
    ])
  );
});

test("a sale takes the supplies of every sold unit", async () => {
  const { db, owner, capId, labelId, roundId, boxId } = counter;

  const sale = await sellNow({ paymentType: "cash", lines: [toSaleLine(roundId, { qty: 3 }), toSaleLine(boxId, { qty: 5 })] });

  const entries = await db
    .selectFrom("stock_entries")
    .select(["consumable_id", "kind", "qty", "reason", "ref_type", "created_by", "created_at"])
    .where("ref_id", "=", sale.id)
    .orderBy("qty")
    .execute();

  const common = { kind: "usage", reason: null, ref_type: "walk_in_sale", created_by: owner.id, created_at: NOW };

  expect(entries).toEqual([
    { ...common, consumable_id: capId, qty: -3 },
    { ...common, consumable_id: labelId, qty: -0.375 },
  ]);
});

test.each(["cash", "e_wallet"] as const)("a deposit paid by %s is stored as collected, line by line as it was sent", async (method) => {
  const { db, owner, roundId } = counter;
  const customerId = await insertBuyer({ db });
  await fillStation({ db, containerType: "round", full: 1 });

  const sale = await sellNow({
    customerId,
    paymentType: "cash",
    lines: [toSaleLine(roundId, { borrowed: 1 })],
    deposit: {
      method,
      lines: [
        { containerType: "round", qty: 2, amount: 25_000 },
        { containerType: "slim", qty: 3, amount: 7 },
      ],
    },
  });

  const entries = await readDeposits(sale.id);

  const common = {
    customer_id: customerId,
    kind: "collected",
    method,
    drawer_session_id: drawers.ownerDrawerId,
    trip_id: null,
    ref_type: "walk_in_sale",
    created_by: owner.id,
    created_at: NOW,
  };

  expect(entries).toEqual([
    { ...common, container_type: "round", qty: 2, amount: 25_000 },
    { ...common, container_type: "slim", qty: 3, amount: 7 },
  ]);
});

test("a deposit without a loan is stored too", async () => {
  const { db, boxId } = counter;
  const customerId = await insertBuyer({ db });

  const sale = await sellNow({
    customerId,
    paymentType: "cash",
    lines: [toSaleLine(boxId)],
    deposit: { method: "cash", lines: [{ containerType: "slim", qty: 1, amount: 500 }] },
  });

  const entries = await readDeposits(sale.id);
  expect(entries).toMatchObject([{ container_type: "slim", qty: 1, amount: 500, kind: "collected" }]);
});

test.each(["cash", "e_wallet", "credit"] as const)("the answer to a %s sale is the stored sale with its names, lines by product name", async (paymentType) => {
  const { db, roundId, slimId, boxId } = counter;
  const customerId = await insertBuyer({ db, isCreditEnabled: true });

  const response = await sell({ customerId, paymentType, lines: [toSaleLine(slimId, { qty: 2 }), toSaleLine(roundId), toSaleLine(boxId)] });

  const sale = response.json();
  const stored = await db.selectFrom("walk_in_sales").selectAll().where("drawer_session_id", "=", drawers.ownerDrawerId).executeTakeFirstOrThrow();
  const cashier = await db.selectFrom("employees").select(["first_name", "last_name"]).where("id", "=", counter.owner.id).executeTakeFirstOrThrow();
  expect(response.statusCode).toBe(200);

  expect(sale).toEqual({
    id: stored.id,
    drawerSessionId: drawers.ownerDrawerId,
    customerId,
    customerName: "Ana Cruz",
    byName: `${cashier.first_name} ${cashier.last_name}`,
    lines: [
      { productId: boxId, productName: "Counter box", qty: 1, unitPrice: 1000, borrowed: 0, returned: 0 },
      { productId: roundId, productName: "Counter round", qty: 1, unitPrice: 3500, borrowed: 0, returned: 0 },
      { productId: slimId, productName: "Counter slim", qty: 2, unitPrice: 2500, borrowed: 0, returned: 0 },
    ],
    amount: 9500,
    paymentType,
    voidedAt: null,
    createdAt: stored.created_at.toISOString(),
    updatedAt: stored.updated_at.toISOString(),
  });
});

test("the lines of the answer follow the name in any letter case, then the product id", async () => {
  const { db, owner } = counter;
  const lowerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002601";
  const higherId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002602";
  const zetaId = await insertPricedProduct({ db, name: "Zeta", amount: 100 });
  const alphaId = await insertPricedProduct({ db, name: "alpha", amount: 100 });

  for (const id of [higherId, lowerId]) {
    await insertProduct({ db, id, name: "Same" });
    await db.insertInto("prices").values({ product_id: id, amount: 100, effective_from: "2026-01-01T00:00:00Z" }).execute();
  }

  const body: TWalkInSaleBody = { paymentType: "cash", lines: [zetaId, higherId, lowerId, alphaId].map((id) => toSaleLine(id)) };

  const sale = await runHandler({
    db,
    actorId: owner.id,
    run: async (ctx) => {
      await sql`set local enable_indexscan = off`.execute(ctx.trx);
      await sql`set local enable_bitmapscan = off`.execute(ctx.trx);

      return createWalkInSale(ctx, { body });
    },
  });

  expect(sale.lines.map(({ productId }) => productId)).toEqual([alphaId, lowerId, higherId, zetaId]);
});

test("a sale without a customer has no customer and writes no movement", async () => {
  const { db, roundId } = counter;

  const response = await sell({ paymentType: "cash", lines: [toSaleLine(roundId)] });

  const movements = await db.selectFrom("container_movements").select("id").execute();
  expect(response.json()).toMatchObject({ customerId: null, customerName: null, amount: 3500 });
  expect(movements).toEqual([]);
});

test.each([
  { name: "deposit", addFailure: addDepositInsertFailure },
  { name: "stock entry", addFailure: addStockInsertFailure },
])("a sale whose $name cannot be written leaves nothing behind", async ({ addFailure }) => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await fillStation({ db, containerType: "round", full: 2 });
  const before = await countCounterRows(db);
  await addFailure(db);

  const response = await sell(toFullBody(customerId));

  const after = await countCounterRows(db);
  expect(response.statusCode).toBe(500);
  expect(after).toEqual(before);
});

test("a sale needs an open drawer of the caller and not of someone else", async () => {
  const { db, boxId } = counter;

  await db.updateTable("drawer_sessions").set({ closed_at: NOW }).where("id", "=", drawers.ownerDrawerId).execute();

  const response = await sell({ paymentType: "cash", lines: [toSaleLine(boxId)] });

  expect(response.statusCode).toBe(409);
  expect(response.json()).toMatchObject({ code: "drawer.not_open", message: "Open your drawer first." });
});
