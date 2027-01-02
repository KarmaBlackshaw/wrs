import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";

const [TWIN_LOW = "", TWIN_HIGH = ""] = [randomUUID(), randomUUID()].toSorted();
const BEFORE_ID = randomUUID();
const FIRST_ID = randomUUID();
const LAST_ID = randomUUID();
const AFTER_ID = randomUUID();

const ALL = [AFTER_ID, LAST_ID, TWIN_HIGH, TWIN_LOW, FIRST_ID, BEFORE_ID];

let desk: Awaited<ReturnType<typeof openTripDesk>>;

const list = async (query: object, as: "owner" | "rider1" = "owner") => {
  const response = await desk.send({ as, fn: "list_trips", payload: { query } });
  const { items, total, page, pageSize } = response.json();

  return { ids: items.map(({ id }: { id: string }) => id), total, page, pageSize };
};

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  await desk.logIn("owner", "rider1");
  await clearTrips(db);
  const { rider1, rider2 } = ids;
  await insertTrip({ db, id: BEFORE_ID, riderId: rider1, status: "reconciled", loadedAt: "2026-03-09T15:59:59.999Z", createdAt: "2026-03-16T04:00:00.000Z" });

  await insertTrip({
    db,
    id: FIRST_ID,
    riderId: rider2,
    status: "returned",
    loadedAt: "2026-03-09T16:00:00.000Z",
    createdAt: "2026-03-15T04:00:00.000Z",
    cashRemitted: 70,
  });

  await insertTrip({ db, id: TWIN_LOW, riderId: rider1, status: "returning", loadedAt: "2026-03-10T04:00:00.000Z", createdAt: "2026-03-14T04:00:00.000Z" });
  await insertTrip({ db, id: TWIN_HIGH, riderId: rider2, status: "open", loadedAt: "2026-03-10T04:00:00.000Z", createdAt: "2026-03-13T04:00:00.000Z" });
  await insertTrip({ db, id: LAST_ID, riderId: rider1, status: "returned", loadedAt: "2026-03-10T15:59:59.999Z", createdAt: "2026-03-08T04:00:00.000Z" });
  await insertTrip({ db, id: AFTER_ID, riderId: rider2, status: "reconciled", loadedAt: "2026-03-10T16:00:00.000Z", createdAt: "2026-03-07T04:00:00.000Z" });
  const customerId = await insertBuyer({ db });
  await insertTripDelivery({ db, tripId: FIRST_ID, customerId, amount: 100, paymentType: "cash" });
});

afterAll(async () => {
  await desk.close();
});

test("trips are listed newest first with equal times by id, as the full trip", async () => {
  const { ids } = desk;

  const response = await desk.send({ fn: "list_trips", payload: { query: {} } });
  const all = await list({});
  const { items } = response.json();

  expect(all).toEqual({ ids: ALL, total: 6, page: 1, pageSize: 25 });

  expect(items[4]).toEqual({
    id: FIRST_ID,
    riderId: ids.rider2,
    riderName: "Ramil Bautista",
    createdBy: ids.rider2,
    createdByName: "Ramil Bautista",
    status: "returned",
    loadedAt: "2026-03-09T16:00:00.000Z",
    endedAt: null,
    returnedAt: null,
    receivedBy: null,
    receivedByName: null,
    receivedDrawerSessionId: null,
    reconciledBy: null,
    reconciledByName: null,
    reconciledAt: null,
    expectedCash: 100,
    cashRemitted: 70,
    cashVariance: -30,
    createdAt: "2026-03-15T04:00:00.000Z",
    updatedAt: "2026-03-15T04:00:00.000Z",
  });
});

test.each<{ name: string; toQuery: () => object; ids: string[] }>([
  { name: "from a Manila day", toQuery: () => ({ from: "2026-03-10" }), ids: [AFTER_ID, LAST_ID, TWIN_HIGH, TWIN_LOW, FIRST_ID] },
  { name: "to a Manila day", toQuery: () => ({ to: "2026-03-10" }), ids: [LAST_ID, TWIN_HIGH, TWIN_LOW, FIRST_ID, BEFORE_ID] },
  { name: "of one day", toQuery: () => ({ from: "2026-03-10", to: "2026-03-10" }), ids: [LAST_ID, TWIN_HIGH, TWIN_LOW, FIRST_ID] },
  { name: "of the day before", toQuery: () => ({ to: "2026-03-09" }), ids: [BEFORE_ID] },
  { name: "of the day after", toQuery: () => ({ from: "2026-03-11" }), ids: [AFTER_ID] },
  { name: "open", toQuery: () => ({ status: "open" }), ids: [TWIN_HIGH] },
  { name: "returning", toQuery: () => ({ status: "returning" }), ids: [TWIN_LOW] },
  { name: "returned", toQuery: () => ({ status: "returned" }), ids: [LAST_ID, FIRST_ID] },
  { name: "reconciled", toQuery: () => ({ status: "reconciled" }), ids: [AFTER_ID, BEFORE_ID] },
  { name: "of one rider", toQuery: () => ({ riderId: desk.ids.rider1 }), ids: [LAST_ID, TWIN_LOW, BEFORE_ID] },
  { name: "of the other rider in capitals", toQuery: () => ({ riderId: desk.ids.rider2.toUpperCase() }), ids: [AFTER_ID, TWIN_HIGH, FIRST_ID] },
  {
    name: "of one day, status and rider together",
    toQuery: () => ({ from: "2026-03-10", to: "2026-03-10", status: "returned", riderId: desk.ids.rider1 }),
    ids: [LAST_ID],
  },
  { name: "matching a text, which filters nothing", toQuery: () => ({ q: "nobody" }), ids: ALL },
])("the trips $name", async ({ toQuery, ids }) => {
  const page = await list(toQuery());

  expect(page).toMatchObject({ ids, total: ids.length });
});

test("pages keep the order and the total, also past the end", async () => {
  const first = await list({ page: 1, pageSize: 3 });
  const second = await list({ page: 2, pageSize: 3 });
  const past = await list({ page: 3, pageSize: 3 });
  const filtered = await list({ page: 2, pageSize: 1, status: "returned" });

  expect([first, second, past, filtered]).toEqual([
    { ids: ALL.slice(0, 3), total: 6, page: 1, pageSize: 3 },
    { ids: ALL.slice(3), total: 6, page: 2, pageSize: 3 },
    { ids: [], total: 6, page: 3, pageSize: 3 },
    { ids: [FIRST_ID], total: 2, page: 2, pageSize: 1 },
  ]);
});

test("a rider sees only his own trips, also when he asks for another rider", async () => {
  const own = [LAST_ID, TWIN_LOW, BEFORE_ID];

  const plain = await list({}, "rider1");
  const other = await list({ riderId: desk.ids.rider2 }, "rider1");
  const returned = await list({ status: "returned" }, "rider1");

  expect([plain, other, returned]).toMatchObject([
    { ids: own, total: 3 },
    { ids: own, total: 3 },
    { ids: [LAST_ID], total: 1 },
  ]);
});

test.each([
  { field: "page", query: { page: 0, pageSize: 0 } },
  { field: "pageSize", query: { pageSize: 101, q: "x".repeat(101) } },
  { field: "q", query: { q: "x".repeat(101), from: "x" } },
  { field: "from", query: { from: "2026-02-30", to: "x" } },
  { field: "to", query: { to: "2026-13-01", status: "x" } },
  { field: "status", query: { status: "x", riderId: "x" } },
  { field: "riderId", query: { riderId: "x" } },
])("a bad $field is named first", async ({ field, query }) => {
  const response = await desk.send({ fn: "list_trips", payload: { query } });

  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({ code: "validation", message: "Some fields are invalid.", details: { field } });
});
