import { randomUUID } from "node:crypto";
import type { TSalesListQuery, TSalesPage } from "@wrs/contract/sale";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertVoid } from "../../support/insertVoid.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const CUSTOMER_ID = randomUUID();
const AT = "2026-06-05T00:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

const toId = (n: number) => `00000000-0000-4000-b110-${String(n).padStart(12, "0")}`;

const list = async (query: TSalesListQuery = {}) => {
  const response = await postRpc({ app: seeded.app, cookies, fn: "list_sales", payload: { query } });

  return response.json<TSalesPage>();
};

const listIds = async (query?: TSalesListQuery) => {
  const { items } = await list(query);

  return items.map(({ id }) => id);
};

const readFullName = async (username: string) => {
  const { first_name: firstName, last_name: lastName } = await seeded.db
    .selectFrom("employees")
    .select(["first_name", "last_name"])
    .where("username", "=", username)
    .executeTakeFirstOrThrow();

  return `${firstName} ${lastName}`;
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cookies = await logInCookies({ app, username: "owner" });
  await insertCustomer({ db, id: CUSTOMER_ID });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("voids").execute();
  await db.deleteFrom("walk_in_sale_lines").execute();
  await db.deleteFrom("walk_in_sales").execute();
  await db.deleteFrom("delivery_lines").execute();
  await db.deleteFrom("deliveries").execute();
});

afterAll(async () => {
  await seeded.close();
});

test("a walk-in sale names its cashier and a delivery the rider of its trip", async () => {
  const { db } = seeded;
  await insertWalkInSale({ db, id: toId(1), amount: 100, paymentType: "cash", createdAt: "2026-06-01T00:00:00.000Z" });
  await insertWalkInSale({ db, id: toId(2), customerId: CUSTOMER_ID, amount: 200, paymentType: "credit", createdAt: "2026-06-02T00:00:00.000Z" });
  await insertDelivery({ db, id: toId(3), customerId: CUSTOMER_ID, amount: 300, paymentType: "e_wallet", createdAt: "2026-06-03T01:02:03.004Z" });
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await db.updateTable("trips").set({ created_by: ownerId, received_by: ownerId, reconciled_by: ownerId }).execute();
  const cashierName = await readFullName("cashier");
  const riderName = await readFullName("rider1");
  const ownerName = await readFullName("owner");

  const page = await list();

  expect(new Set([cashierName, riderName, ownerName]).size).toBe(3);

  expect(page).toEqual({
    items: [
      {
        id: toId(3),
        source: "delivery",
        createdAt: "2026-06-03T01:02:03.004Z",
        customerName: "Ana Cruz",
        byName: riderName,
        lines: [],
        amount: 300,
        paymentType: "e_wallet",
        voidStatus: "none",
      },
      {
        id: toId(2),
        source: "walk_in",
        createdAt: "2026-06-02T00:00:00.000Z",
        customerName: "Ana Cruz",
        byName: cashierName,
        lines: [],
        amount: 200,
        paymentType: "credit",
        voidStatus: "none",
      },
      {
        id: toId(1),
        source: "walk_in",
        createdAt: "2026-06-01T00:00:00.000Z",
        customerName: null,
        byName: cashierName,
        lines: [],
        amount: 100,
        paymentType: "cash",
        voidStatus: "none",
      },
    ],
    total: 3,
    page: 1,
    pageSize: 25,
    totals: { amount: 600, count: 3 },
  });
});

test("keeps one source, one payment type or both, and totals only what it keeps", async () => {
  const { db } = seeded;
  await insertWalkInSale({ db, id: toId(1), amount: 1, paymentType: "cash", createdAt: AT });
  await insertWalkInSale({ db, id: toId(2), amount: 2, paymentType: "credit", customerId: CUSTOMER_ID, createdAt: AT });
  await insertDelivery({ db, id: toId(3), customerId: CUSTOMER_ID, amount: 4, paymentType: "cash", createdAt: AT });
  await insertDelivery({ db, id: toId(4), customerId: CUSTOMER_ID, amount: 8, paymentType: "e_wallet", createdAt: AT });

  const walkIns = await list({ source: "walk_in" });
  const deliveries = await list({ source: "delivery" });
  const cash = await list({ paymentType: "cash" });
  const both = await list({ source: "delivery", paymentType: "cash" });

  expect(walkIns).toMatchObject({ items: [{ id: toId(2) }, { id: toId(1) }], total: 2, totals: { amount: 3, count: 2 } });
  expect(deliveries).toMatchObject({ items: [{ id: toId(4) }, { id: toId(3) }], total: 2, totals: { amount: 12, count: 2 } });
  expect(cash).toMatchObject({ items: [{ id: toId(3) }, { id: toId(1) }], total: 2, totals: { amount: 5, count: 2 } });
  expect(both).toMatchObject({ items: [{ id: toId(3) }], total: 1, totals: { amount: 4, count: 1 } });
});

test("days are Manila days, from the first instant of from to the last one of to", async () => {
  const { db } = seeded;
  await insertWalkInSale({ db, id: toId(1), amount: 1, createdAt: "2026-06-09T15:59:59.999Z" });
  await insertWalkInSale({ db, id: toId(2), amount: 2, createdAt: "2026-06-09T16:00:00.000Z" });
  await insertDelivery({ db, id: toId(3), customerId: CUSTOMER_ID, amount: 4, createdAt: "2026-06-11T15:59:59.999Z" });
  await insertDelivery({ db, id: toId(4), customerId: CUSTOMER_ID, amount: 8, createdAt: "2026-06-11T16:00:00.000Z" });

  const both = await list({ from: "2026-06-10", to: "2026-06-11" });
  const fromOnly = await listIds({ from: "2026-06-10" });
  const toOnly = await listIds({ to: "2026-06-11" });

  expect(both).toMatchObject({ items: [{ id: toId(3) }, { id: toId(2) }], total: 2, totals: { amount: 6, count: 2 } });
  expect(fromOnly).toEqual([4, 3, 2].map(toId));
  expect(toOnly).toEqual([3, 2, 1].map(toId));
});

test("totals every page without the voided sales, also above the integer limit", async () => {
  const { db } = seeded;
  await insertWalkInSale({ db, id: toId(1), amount: 2_000_000_000, createdAt: AT });
  await insertDelivery({ db, id: toId(2), customerId: CUSTOMER_ID, amount: 2_000_000_001, createdAt: AT });
  await insertWalkInSale({ db, id: toId(3), amount: 5, createdAt: AT, voidedAt: AT });
  await insertDelivery({ db, id: toId(4), customerId: CUSTOMER_ID, amount: 7, createdAt: AT, voidedAt: AT });

  const second = await list({ page: 2, pageSize: 1 });
  const past = await list({ page: 9 });
  const totals = { amount: 4_000_000_001, count: 2 };

  expect(second).toMatchObject({ items: [{ id: toId(3), voidStatus: "voided" }], total: 4, page: 2, pageSize: 1, totals });
  expect(past).toEqual({ items: [], total: 4, page: 9, pageSize: 25, totals });
});

test("totals nothing as zero", async () => {
  const page = await list();

  expect(page).toEqual({ items: [], total: 0, page: 1, pageSize: 25, totals: { amount: 0, count: 0 } });
});

test("sales of one instant are ordered by id, highest first, across sources and pages", async () => {
  const { db } = seeded;

  for (const n of [5, 1, 3]) {
    await insertWalkInSale({ db, id: toId(n), amount: 1, createdAt: AT });
  }

  for (const n of [2, 6, 4]) {
    await insertDelivery({ db, id: toId(n), customerId: CUSTOMER_ID, amount: 1, createdAt: AT });
  }

  const first = await listIds({ pageSize: 4 });
  const second = await listIds({ page: 2, pageSize: 4 });

  expect(first).toEqual([6, 5, 4, 3].map(toId));
  expect(second).toEqual([2, 1].map(toId));
});

test("a later sale comes before one with a higher id", async () => {
  const { db } = seeded;
  await insertWalkInSale({ db, id: toId(1), amount: 1, createdAt: "2026-06-06T00:00:00.000Z" });
  await insertWalkInSale({ db, id: toId(2), amount: 1, createdAt: AT });

  const ids = await listIds();

  expect(ids).toEqual([1, 2].map(toId));
});

test("a void request shows as pending only while it waits and only for its own kind of sale", async () => {
  const { db } = seeded;

  for (const n of [1, 2, 3, 4]) {
    await insertWalkInSale({ db, id: toId(n), amount: 1, createdAt: AT });
    await insertDelivery({ db, id: toId(n + 10), customerId: CUSTOMER_ID, amount: 1, createdAt: AT });
  }

  await insertWalkInSale({ db, id: toId(5), amount: 1, createdAt: AT, voidedAt: AT });
  await insertDelivery({ db, id: toId(15), customerId: CUSTOMER_ID, amount: 1, createdAt: AT, voidedAt: AT });

  await insertVoid({ db, refType: "walk_in_sale", refId: toId(1), status: "pending" });
  await insertVoid({ db, refType: "walk_in_sale", refId: toId(2), status: "approved" });
  await insertVoid({ db, refType: "walk_in_sale", refId: toId(3), status: "rejected" });
  await insertVoid({ db, refType: "delivery", refId: toId(4), status: "pending" });
  await insertVoid({ db, refType: "walk_in_sale", refId: toId(5), status: "pending" });
  await insertVoid({ db, refType: "delivery", refId: toId(11), status: "pending" });
  await insertVoid({ db, refType: "delivery", refId: toId(12), status: "approved" });
  await insertVoid({ db, refType: "delivery", refId: toId(13), status: "rejected" });
  await insertVoid({ db, refType: "walk_in_sale", refId: toId(14), status: "pending" });
  await insertVoid({ db, refType: "delivery", refId: toId(15), status: "pending" });

  const { items } = await list();

  expect(items.map(({ id, voidStatus }) => [id, voidStatus])).toEqual([
    [toId(15), "voided"],
    [toId(14), "none"],
    [toId(13), "none"],
    [toId(12), "none"],
    [toId(11), "pending"],
    [toId(5), "voided"],
    [toId(4), "none"],
    [toId(3), "none"],
    [toId(2), "none"],
    [toId(1), "pending"],
  ]);
});

test("each sale has its own lines, by product name and then product id", async () => {
  const { db } = seeded;
  const names = ["Zeta", "alpha", "Ñandu", "Nora", "Same", "Same"].map((name, index) => ({ n: index + 1, name }));
  const toProductId = (n: number) => `00000000-0000-4000-b900-${String(n).padStart(12, "0")}`;

  for (const { n, name } of names.toReversed()) {
    await insertProduct({ db, id: toProductId(n), name });
  }

  await insertWalkInSale({ db, id: toId(1), amount: 1, createdAt: AT });
  await insertDelivery({ db, id: toId(2), customerId: CUSTOMER_ID, amount: 1, createdAt: AT });
  const walkInLines = [6, 4, 1, 5, 3, 2].map((n) => ({ sale_id: toId(1), product_id: toProductId(n), qty: n, unit_price: 1 }));
  const deliveryLines = [1, 2].map((n) => ({ delivery_id: toId(2), product_id: toProductId(n), qty: n * 10, unit_price: 1 }));
  await db.insertInto("walk_in_sale_lines").values(walkInLines).execute();
  await db.insertInto("delivery_lines").values(deliveryLines).execute();

  const { items } = await list();

  expect(items.map(({ lines }) => lines)).toEqual([
    [
      { productId: toProductId(2), productName: "alpha", qty: 20 },
      { productId: toProductId(1), productName: "Zeta", qty: 10 },
    ],
    [
      { productId: toProductId(2), productName: "alpha", qty: 2 },
      { productId: toProductId(3), productName: "Ñandu", qty: 3 },
      { productId: toProductId(4), productName: "Nora", qty: 4 },
      { productId: toProductId(5), productName: "Same", qty: 5 },
      { productId: toProductId(6), productName: "Same", qty: 6 },
      { productId: toProductId(1), productName: "Zeta", qty: 1 },
    ],
  ]);
});
