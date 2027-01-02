import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runRpc } from "../../support/runRpc.ts";

const NOW = new Date("2026-06-30T17:00:00.000Z");
const PAST = "2026-01-01T00:00:00Z";
const FUTURE = "2026-07-01T00:00:00Z";
const SESSION_ID = randomUUID();

const NAME_ORDERED = [
  { id: "f0000000-0000-4000-8000-000000000001", name: "alpha" },
  { id: "e0000000-0000-4000-8000-000000000002", name: "Beta" },
  { id: "d0000000-0000-4000-8000-000000000003", name: "Élan" },
  { id: "10000000-0000-4000-8000-000000000004", name: "Twin" },
  { id: "20000000-0000-4000-8000-000000000005", name: "Twin" },
];
const ORDERED_IDS = NAME_ORDERED.map(({ id }) => id);

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let customerId: string;
let mainId: string;
let tierId: string;
let unpricedId: string;

const get = (id: string | null) => desk.send({ fn: "get_trip", payload: { id } });

const readAt = (id: string) => runRpc({ db: desk.db, fn: "get_trip", rawArgs: { id }, actorId: desk.ids.owner, now: NOW });

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  await desk.logIn("owner", "rider1", "rider2");
  await clearTrips(db);
  customerId = await insertBuyer({ db });
  await insertDrawerSession({ db, id: SESSION_ID, cashierId: ids.washer, closedAt: PAST });
  mainId = await insertPricedProduct({ db, name: "apple", amount: 3500, containerType: "round" });
  tierId = await insertPricedProduct({ db, name: "Banana", amount: 1000 });
  unpricedId = randomUUID();
  await insertProduct({ db, id: unpricedId, name: "cherry" });

  for (const product of NAME_ORDERED.toReversed()) {
    await insertProduct({ db, ...product });
  }

  await sql`alter table products alter column name type varchar(255) collate "C"`.execute(db);

  await db
    .insertInto("prices")
    .values([
      { product_id: mainId, amount: 3600, effective_from: "2026-06-30T17:00:00Z" },
      { product_id: mainId, amount: 9999, effective_from: FUTURE },
    ])
    .execute();

  await db.insertInto("customer_prices").values({ customer_id: customerId, product_id: mainId, amount: 1, effective_from: PAST }).execute();

  await db
    .insertInto("price_tiers")
    .values([
      { product_id: tierId, customer_type: null, min_qty: 2, amount: 10, effective_from: PAST },
      { product_id: tierId, customer_type: "wholesale", min_qty: 1, amount: 20, effective_from: PAST },
    ])
    .execute();
});

beforeEach(async () => {
  await clearTrips(desk.db);
});

afterAll(async () => {
  await desk.close();
});

test("every field of a trip, a line and a delivery", async () => {
  const { db, ids } = desk;

  const tripId = await insertTrip({
    db,
    riderId: ids.rider1,
    createdBy: ids.multi,
    status: "reconciled",
    loadedAt: "2026-03-10T01:00:00.001Z",
    endedAt: "2026-03-10T08:00:00.002Z",
    returnedAt: "2026-03-10T09:00:00.003Z",
    cashRemitted: 4000,
    receivedBy: ids.cashier,
    drawerSessionId: SESSION_ID,
    reconciledBy: ids.owner,
    reconciledAt: "2026-03-10T10:00:00.004Z",
    createdAt: "2026-03-10T00:00:00.005Z",
    updatedAt: "2026-03-10T11:00:00.006Z",
    lines: [{ productId: mainId, loaded: 20, returnedFull: 11, returnedEmpty: 9 }],
  });

  const deliveryId = await insertTripDelivery({
    db,
    tripId,
    customerId,
    amount: 5100,
    paymentType: "cash",
    createdAt: "2026-03-10T02:00:00.007Z",
    updatedAt: "2026-03-10T02:30:00.008Z",
    lines: [{ productId: mainId, qty: 7, unitPrice: 1700, emptiesCollected: 5 }],
  });

  const trip = await readAt(tripId);

  expect(trip).toEqual({
    id: tripId,
    riderId: ids.rider1,
    riderName: "Mario Cruz",
    createdBy: ids.multi,
    createdByName: "Corazon Villanueva",
    status: "reconciled",
    loadedAt: "2026-03-10T01:00:00.001Z",
    endedAt: "2026-03-10T08:00:00.002Z",
    returnedAt: "2026-03-10T09:00:00.003Z",
    receivedBy: ids.cashier,
    receivedByName: "Ligaya Santos",
    receivedDrawerSessionId: SESSION_ID,
    reconciledBy: ids.owner,
    reconciledByName: "Demo Owner",
    reconciledAt: "2026-03-10T10:00:00.004Z",
    expectedCash: 5100,
    cashRemitted: 4000,
    cashVariance: -1100,
    createdAt: "2026-03-10T00:00:00.005Z",
    updatedAt: "2026-03-10T11:00:00.006Z",
    hasShortage: false,
    lines: [
      {
        productId: mainId,
        productName: "apple",
        unitPrice: 3600,
        loaded: 20,
        delivered: 7,
        remaining: 13,
        expectedFull: 13,
        returnedFull: 11,
        emptiesCollected: 5,
        returnedEmpty: 9,
        varianceFull: -2,
        varianceEmpty: 4,
      },
    ],
    deliveries: [
      {
        id: deliveryId,
        tripId,
        customerId,
        customerName: "Ana Cruz",
        riderName: "Mario Cruz",
        amount: 5100,
        paymentType: "cash",
        depositCollected: 0,
        voidedAt: null,
        createdAt: "2026-03-10T02:00:00.007Z",
        updatedAt: "2026-03-10T02:30:00.008Z",
        lines: [{ productId: mainId, productName: "apple", qty: 7, unitPrice: 1700, emptiesCollected: 5 }],
      },
    ],
  });
});

test("an open trip has no receiver, no reconciler, no returns and no variances", async () => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, lines: [{ productId: mainId, loaded: 4 }] });

  const response = await get(tripId);

  expect(response.json()).toMatchObject({
    endedAt: null,
    returnedAt: null,
    receivedBy: null,
    receivedByName: null,
    receivedDrawerSessionId: null,
    reconciledBy: null,
    reconciledByName: null,
    reconciledAt: null,
    cashRemitted: null,
    cashVariance: null,
    deliveries: [],
    lines: [
      {
        loaded: 4,
        delivered: 0,
        remaining: 4,
        expectedFull: 4,
        returnedFull: null,
        emptiesCollected: 0,
        returnedEmpty: null,
        varianceFull: null,
        varianceEmpty: null,
      },
    ],
  });
});

test("a line delivered more than loaded has a negative remaining and expects no full one", async () => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, lines: [{ productId: mainId, loaded: 4, returnedFull: 2, returnedEmpty: 0 }] });
  await insertTripDelivery({ db, tripId, customerId, amount: 1, lines: [{ productId: mainId, qty: 6, unitPrice: 1, emptiesCollected: 3 }] });

  const response = await get(tripId);

  expect(response.json().lines).toMatchObject([{ delivered: 6, remaining: -2, expectedFull: 0, varianceFull: 2, varianceEmpty: -3 }]);
});

test("delivered and collected add the deliveries of this trip that are not voided", async () => {
  const { db, ids } = desk;

  const lines = [
    { productId: mainId, loaded: 100 },
    { productId: tierId, loaded: 100 },
  ];

  const tripId = await insertTrip({ db, riderId: ids.rider1, lines });
  const otherId = await insertTrip({ db, riderId: ids.rider2, lines });
  const common = { db, customerId, amount: 1 };
  await insertTripDelivery({ ...common, tripId, lines: [{ productId: mainId, qty: 4, unitPrice: 1, emptiesCollected: 3 }] });

  await insertTripDelivery({
    ...common,
    tripId,
    lines: [
      { productId: mainId, qty: 3, unitPrice: 1, emptiesCollected: 2 },
      { productId: tierId, qty: 20, unitPrice: 1, emptiesCollected: 1 },
    ],
  });

  const voidedId = await insertTripDelivery({
    ...common,
    tripId,
    voidedAt: "2026-03-10T05:00:00.000Z",
    createdAt: "2026-03-10T04:00:00.000Z",
    lines: [{ productId: mainId, qty: 50, unitPrice: 1, emptiesCollected: 40 }],
  });

  await insertTripDelivery({ ...common, tripId: otherId, lines: [{ productId: mainId, qty: 30, unitPrice: 1, emptiesCollected: 30 }] });

  const response = await get(tripId);
  const { lines: read, deliveries } = response.json();

  expect(read).toMatchObject([
    { productId: mainId, delivered: 7, emptiesCollected: 5 },
    { productId: tierId, delivered: 20, emptiesCollected: 1 },
  ]);

  expect(deliveries).toHaveLength(3);
  expect(deliveries[2]).toMatchObject({ id: voidedId, voidedAt: "2026-03-10T05:00:00.000Z" });
});

test("the price is today's without a customer or a tier above one piece, or 0", async () => {
  const { db, ids } = desk;
  const lines = [mainId, tierId, unpricedId].map((productId) => ({ productId, loaded: 50 }));
  const tripId = await insertTrip({ db, riderId: ids.rider1, lines });

  const trip = await readAt(tripId);

  expect(trip).toMatchObject({
    lines: [
      { productName: "apple", unitPrice: 3600 },
      { productName: "Banana", unitPrice: 1000 },
      { productName: "cherry", unitPrice: 0 },
    ],
  });
});

test("lines are ordered by name in language order, then by id, also where the column sorts by bytes", async () => {
  const { db, ids } = desk;
  const lines = ORDERED_IDS.toReversed().map((productId) => ({ productId, loaded: 1 }));
  const tripId = await insertTrip({ db, riderId: ids.rider1, lines });

  const response = await get(tripId);

  expect(response.json().lines.map(({ productId }: { productId: string }) => productId)).toEqual(ORDERED_IDS);
});

test("deliveries and their lines are ordered, equal times by id", async () => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1 });
  const sorted = Array.from({ length: 8 }, () => randomUUID()).toSorted();
  const inserted = [5, 2, 7, 0, 6, 1, 4, 3].flatMap((index) => sorted.slice(index, index + 1));
  const lateId = randomUUID();
  const common = { db, tripId, customerId, amount: 1 };
  const lines = ORDERED_IDS.toReversed().map((productId) => ({ productId, qty: 1, unitPrice: 1 }));
  await insertTripDelivery({ ...common, id: lateId, createdAt: "2026-03-10T03:00:00.000Z", lines: [{ productId: mainId, qty: 9, unitPrice: 1 }] });

  for (const id of inserted) {
    await insertTripDelivery({ ...common, id, createdAt: "2026-03-10T02:00:00.000Z", lines: id === sorted[0] ? lines : [] });
  }

  const response = await get(tripId);
  const deliveries: { id: string; lines: { productId: string }[] }[] = response.json().deliveries;

  expect(deliveries.map(({ id }) => id)).toEqual([...sorted, lateId]);
  expect(deliveries.map((delivery) => delivery.lines.map(({ productId }) => productId))).toEqual([ORDERED_IDS, [], [], [], [], [], [], [], [mainId]]);
});

test.each([
  { name: "none", shortages: [], hasShortage: false },
  { name: "one", shortages: [{}], hasShortage: true },
  { name: "only a dismissed one", shortages: [{ dismissedAt: PAST }], hasShortage: false },
  { name: "a dismissed and an open one", shortages: [{ dismissedAt: PAST }, {}], hasShortage: true },
  { name: "only one of a drawer", shortages: [{ source: "drawer" as const }], hasShortage: false },
])("hasShortage with $name", async ({ shortages, hasShortage }) => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, status: "returned" });
  const otherId = await insertTrip({ db, riderId: ids.rider2, status: "returned" });
  await insertShortage({ db, refId: otherId, employeeId: ids.rider2 });

  for (const shortage of shortages) {
    await insertShortage({ db, refId: tripId, employeeId: ids.rider1, ...shortage });
  }

  const response = await get(tripId);

  expect(response.json().hasShortage).toBe(hasShortage);
});

test.each([
  { name: "an unknown id", id: randomUUID() },
  { name: "null", id: null },
])("$name is not found", async ({ id }) => {
  const response = await get(id);

  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual({ code: "not_found", message: "Trip not found." });
});

test("a rider reads his own trip in capitals and not the trip of another rider", async () => {
  const { db, ids } = desk;
  const ownId = await insertTrip({ db, riderId: ids.rider1 });
  const otherId = await insertTrip({ db, riderId: ids.rider2 });

  const own = await desk.send({ as: "rider1", fn: "get_trip", payload: { id: ownId.toUpperCase() } });
  const other = await desk.send({ as: "rider1", fn: "get_trip", payload: { id: otherId } });
  const missing = await desk.send({ as: "rider1", fn: "get_trip", payload: { id: randomUUID() } });

  expect(own.statusCode).toBe(200);
  expect(own.json()).toMatchObject({ id: ownId });
  expect(other.statusCode).toBe(403);
  expect(other.json()).toEqual({ code: "trip.not_owner", message: "This trip belongs to another rider." });
  expect(missing.statusCode).toBe(404);
});
