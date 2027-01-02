import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, onTestFinished, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";

const [TWIN_LOW = "", TWIN_HIGH = ""] = [randomUUID(), randomUUID()].toSorted();
const OLD_ID = randomUUID();
const NEW_ID = randomUUID();
const ALL = [NEW_ID, TWIN_HIGH, TWIN_LOW, OLD_ID];

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let firstTripId: string;
let secondTripId: string;
let firstCustomerId: string;
let secondCustomerId: string;
let appleId: string;
let bananaId: string;

const list = async (query: object, as: "owner" | "rider1" | "rider2" = "owner") => {
  const response = await desk.send({ as, fn: "list_deliveries", payload: { query } });
  const { items, total, page, pageSize } = response.json();

  return { ids: items.map(({ id }: { id: string }) => id), total, page, pageSize };
};

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  await desk.logIn("owner", "rider1", "rider2");
  await clearTrips(db);
  bananaId = "10000000-0000-4000-8000-000000000001";
  await insertProduct({ db, id: bananaId, name: "Banana" });
  appleId = "f0000000-0000-4000-8000-000000000002";
  await insertProduct({ db, id: appleId, name: "apple" });
  firstCustomerId = await insertBuyer({ db });
  secondCustomerId = await insertBuyer({ db });
  firstTripId = await insertTrip({ db, riderId: ids.rider1 });
  secondTripId = await insertTrip({ db, riderId: ids.rider2 });
  const first = { db, tripId: firstTripId, customerId: firstCustomerId };
  const second = { db, tripId: secondTripId, customerId: secondCustomerId };

  await insertTripDelivery({
    ...first,
    id: OLD_ID,
    amount: 100,
    createdAt: "2026-03-10T01:00:00.001Z",
    updatedAt: "2026-03-10T09:00:00.002Z",
    voidedAt: "2026-03-10T01:20:00.003Z",
    paymentType: "e_wallet",
    lines: [
      { productId: bananaId, qty: 2, unitPrice: 30, emptiesCollected: 1 },
      { productId: appleId, qty: 5, unitPrice: 8, emptiesCollected: 4 },
    ],
  });

  await insertTripDelivery({ ...second, id: TWIN_LOW, amount: 200, createdAt: "2026-03-10T02:00:00.000Z", updatedAt: "2026-03-10T07:00:00.000Z" });

  await insertTripDelivery({
    ...first,
    id: TWIN_HIGH,
    amount: 300,
    createdAt: "2026-03-10T02:00:00.000Z",
    updatedAt: "2026-03-10T08:00:00.000Z",
    customerId: secondCustomerId,
  });

  await insertTripDelivery({
    ...second,
    id: NEW_ID,
    amount: 400,
    createdAt: "2026-03-10T03:00:00.000Z",
    updatedAt: "2026-03-10T06:00:00.000Z",
    customerId: firstCustomerId,
  });

  const deposit = { db, customerId: firstCustomerId, refType: "delivery", refId: OLD_ID };
  await insertDepositEntry({ ...deposit, amount: 500, method: "cash" });
  await insertDepositEntry({ ...deposit, amount: 70, method: "e_wallet" });
  await insertDepositEntry({ ...deposit, amount: 8, containerType: "slim" });
  await insertDepositEntry({ ...deposit, amount: 3000, kind: "refunded" });
  await insertDepositEntry({ ...deposit, amount: 4000, kind: "forfeited" });
  await insertDepositEntry({ ...deposit, amount: 5000, kind: "waived" });
  await insertDepositEntry({ ...deposit, amount: 6000, refType: "walk_in_sale" });
  await insertDepositEntry({ ...deposit, amount: 9, refId: NEW_ID, tripId: firstTripId });
});

afterAll(async () => {
  await desk.close();
});

test("deliveries are listed newest first, equal times by id, voided ones included, as the full delivery", async () => {
  const response = await desk.send({ fn: "list_deliveries", payload: { query: {} } });
  const all = await list({});
  const { items } = response.json();

  expect(all).toEqual({ ids: ALL, total: 4, page: 1, pageSize: 25 });

  expect(items[3]).toEqual({
    id: OLD_ID,
    tripId: firstTripId,
    customerId: firstCustomerId,
    customerName: "Ana Cruz",
    riderName: "Mario Cruz",
    amount: 100,
    paymentType: "e_wallet",
    depositCollected: 578,
    voidedAt: "2026-03-10T01:20:00.003Z",
    createdAt: "2026-03-10T01:00:00.001Z",
    updatedAt: "2026-03-10T09:00:00.002Z",
    lines: [
      { productId: appleId, productName: "apple", qty: 5, unitPrice: 8, emptiesCollected: 4 },
      { productId: bananaId, productName: "Banana", qty: 2, unitPrice: 30, emptiesCollected: 1 },
    ],
  });

  expect(items.map(({ depositCollected }: { depositCollected: number }) => depositCollected)).toEqual([9, 0, 0, 578]);
  expect(items.map(({ lines }: { lines: unknown[] }) => lines.length)).toEqual([0, 0, 0, 2]);
});

test.each<{ name: string; toQuery: () => object; ids: string[] }>([
  { name: "of one customer", toQuery: () => ({ customerId: firstCustomerId }), ids: [NEW_ID, OLD_ID] },
  { name: "of one trip in capitals", toQuery: () => ({ tripId: secondTripId.toUpperCase() }), ids: [NEW_ID, TWIN_LOW] },
  { name: "of one customer on one trip", toQuery: () => ({ customerId: firstCustomerId, tripId: firstTripId }), ids: [OLD_ID] },
  { name: "matching a text, which filters nothing", toQuery: () => ({ q: "nobody" }), ids: ALL },
  { name: "of an unknown trip", toQuery: () => ({ tripId: randomUUID() }), ids: [] },
  { name: "of an unknown customer", toQuery: () => ({ customerId: randomUUID() }), ids: [] },
])("the deliveries $name", async ({ toQuery, ids }) => {
  const page = await list(toQuery());

  expect(page).toMatchObject({ ids, total: ids.length });
});

test("many deliveries of one time are listed by id, each with only its own lines", async () => {
  const { db } = desk;
  const customerId = await insertBuyer({ db });
  const sorted = Array.from({ length: 8 }, () => randomUUID()).toSorted();
  const inserted = [5, 2, 7, 0, 6, 1, 4, 3].flatMap((index) => sorted.slice(index, index + 1));

  onTestFinished(async () => {
    await db.deleteFrom("delivery_lines").where("delivery_id", "in", sorted).execute();
    await db.deleteFrom("deliveries").where("id", "in", sorted).execute();
  });

  for (const id of inserted) {
    const lines = [{ productId: appleId, qty: sorted.indexOf(id) + 1, unitPrice: 1 }];
    await insertTripDelivery({ db, id, tripId: firstTripId, customerId, amount: 1, createdAt: "2026-03-10T04:00:00.000Z", lines });
  }

  const response = await desk.send({ fn: "list_deliveries", payload: { query: { customerId } } });
  const items: { id: string; lines: { qty: number }[] }[] = response.json().items;

  expect(items.map(({ id, lines }) => [id, lines.map(({ qty }) => qty)])).toEqual(sorted.map((id, index) => [id, [index + 1]]).toReversed());
});

test("pages keep the order and the total, also past the end", async () => {
  const first = await list({ page: 1, pageSize: 3 });
  const second = await list({ page: 2, pageSize: 3 });
  const past = await list({ page: 3, pageSize: 3 });

  expect([first, second, past]).toEqual([
    { ids: ALL.slice(0, 3), total: 4, page: 1, pageSize: 3 },
    { ids: [OLD_ID], total: 4, page: 2, pageSize: 3 },
    { ids: [], total: 4, page: 3, pageSize: 3 },
  ]);
});

test("a rider sees only the deliveries of his trips, also when he filters", async () => {
  const own = await list({}, "rider1");
  const byCustomer = await list({ customerId: firstCustomerId }, "rider1");
  const byTrip = await list({ tripId: firstTripId }, "rider1");
  const unknown = await list({ tripId: randomUUID() }, "rider1");
  const other = await list({}, "rider2");

  expect([own, byCustomer, byTrip, unknown, other]).toMatchObject([
    { ids: [TWIN_HIGH, OLD_ID], total: 2 },
    { ids: [OLD_ID], total: 1 },
    { ids: [TWIN_HIGH, OLD_ID], total: 2 },
    { ids: [], total: 0 },
    { ids: [NEW_ID, TWIN_LOW], total: 2 },
  ]);
});

test("a rider cannot ask for the trip of another rider", async () => {
  const response = await desk.send({ as: "rider1", fn: "list_deliveries", payload: { query: { tripId: secondTripId } } });

  expect(response.statusCode).toBe(403);
  expect(response.json()).toEqual({ code: "trip.not_owner", message: "This trip belongs to another rider." });
});

test("a bad filter comes before the trip of another rider", async () => {
  const response = await desk.send({ as: "rider1", fn: "list_deliveries", payload: { query: { tripId: secondTripId, customerId: "x" } } });

  expect(response.statusCode).toBe(400);
  expect(response.json()).toMatchObject({ details: { field: "customerId" } });
});

test.each([
  { field: "page", query: { page: 0, pageSize: 0 } },
  { field: "pageSize", query: { pageSize: 101, q: "x".repeat(101) } },
  { field: "q", query: { q: "x".repeat(101), customerId: "x" } },
  { field: "customerId", query: { customerId: "x", tripId: "x" } },
  { field: "tripId", query: { tripId: "x" } },
])("a bad $field is named first", async ({ field, query }) => {
  const response = await desk.send({ fn: "list_deliveries", payload: { query } });

  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({ code: "validation", message: "Some fields are invalid.", details: { field } });
});
