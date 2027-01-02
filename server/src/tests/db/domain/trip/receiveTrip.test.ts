import { randomUUID } from "node:crypto";
import type { TReceiveBody, TTripStatus } from "@wrs/contract/trip";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { countTripRows } from "../../support/countTripRows.ts";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runRpc } from "../../support/runRpc.ts";
import { sendWhileHeld } from "../../support/sendWhileHeld.ts";

const NOW = new Date("2026-06-30T17:00:00.123Z");
const UNKNOWN_ID = randomUUID();

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let roundId: string;
let slimId: string;
let boxId: string;

const returned = (productId: string, returnedFull = 0, returnedEmpty = 0) => ({ productId, returnedFull, returnedEmpty });

const send = (id: string | null, body: object) => desk.send({ as: "cashier", fn: "receive_trip", payload: { id, body } });

const receiveNow = (id: string, body: TReceiveBody) => runRpc({ db: desk.db, fn: "receive_trip", rawArgs: { id, body }, actorId: desk.ids.owner, now: NOW });

const newTrip = (status: TTripStatus = "returning") =>
  insertTrip({
    db: desk.db,
    riderId: desk.ids.rider1,
    status,
    lines: [
      { productId: roundId, loaded: 5 },
      { productId: slimId, loaded: 4 },
      { productId: boxId, loaded: 3 },
    ],
  });

const openDrawer = async (cashierId: string) => {
  const id = randomUUID();
  await insertDrawerSession({ db: desk.db, id, cashierId, openingCash: 1000 });

  return id;
};

const readTripRow = (id: string) =>
  desk.db
    .selectFrom("trips")
    .select(["status", "returned_at", "cash_remitted", "received_by", "received_drawer_session_id", "reconciled_by"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

const readLines = (id: string) =>
  desk.db
    .selectFrom("trip_lines")
    .select(["product_id", "loaded", "returned_full", "returned_empty"])
    .where("trip_id", "=", id)
    .orderBy("loaded", "desc")
    .execute();

const readMovements = (tripId: string) =>
  desk.db
    .selectFrom("container_movements")
    .select([
      "type",
      "container_type",
      "qty",
      "full",
      "from_location",
      "to_location",
      "rider_id",
      "customer_id",
      "ref_type",
      "reason",
      "created_by",
      "created_at",
    ])
    .where("ref_id", "=", tripId)
    .orderBy("container_type")
    .orderBy("full", "desc")
    .orderBy("qty")
    .execute();

const movement = (containerType: string, isFull: boolean, qty: number) => ({
  type: "returned",
  container_type: containerType,
  qty,
  full: isFull,
  from_location: "rider",
  to_location: "station",
  rider_id: desk.ids.rider1,
  customer_id: null,
  ref_type: "trip",
  reason: null,
  created_by: desk.ids.owner,
  created_at: NOW,
});

const UNTOUCHED = { status: "returning", returned_at: null, cash_remitted: null, received_by: null, received_drawer_session_id: null, reconciled_by: null };

beforeAll(async () => {
  desk = await openTripDesk();
  const { db } = desk;
  await desk.logIn("owner", "cashier");
  await db.updateTable("container_types").set({ deliverable: true }).where("code", "=", "slim").execute();
  roundId = await insertPricedProduct({ db, name: "Back round", amount: 3500, containerType: "round" });
  slimId = await insertPricedProduct({ db, name: "Back slim", amount: 2500, containerType: "slim" });
  boxId = await insertPricedProduct({ db, name: "Back box", amount: 100 });
});

beforeEach(async () => {
  const { db } = desk;
  await clearTrips(db);
  await db.deleteFrom("container_movements").execute();
  await db.updateTable("drawer_sessions").set({ closed_at: NOW }).where("closed_at", "is", null).execute();
});

afterAll(async () => {
  await desk.close();
});

test("a receive writes the trip, the lines and one movement for every returned count", async () => {
  const { db, ids } = desk;
  const drawerId = await openDrawer(ids.owner);
  await openDrawer(ids.cashier);
  const tripId = await newTrip();

  const trip = await receiveNow(tripId.toUpperCase(), {
    lines: [returned(roundId.toUpperCase(), 3, 2), returned(slimId, 6, 7), returned(boxId, 1, 8)],
    cashRemitted: 4321,
  });

  const row = await readTripRow(tripId);
  const lines = await readLines(tripId);
  const movements = await readMovements(tripId);

  expect(row).toEqual({
    status: "returned",
    returned_at: NOW,
    cash_remitted: 4321,
    received_by: ids.owner,
    received_drawer_session_id: drawerId,
    reconciled_by: null,
  });

  expect(lines).toEqual([
    { product_id: roundId, loaded: 5, returned_full: 3, returned_empty: 2 },
    { product_id: slimId, loaded: 4, returned_full: 6, returned_empty: 7 },
    { product_id: boxId, loaded: 3, returned_full: 1, returned_empty: 8 },
  ]);

  expect(movements).toEqual([movement("round", true, 3), movement("round", false, 2), movement("slim", true, 6), movement("slim", false, 7)]);
  expect(trip).toMatchObject({ id: tripId, status: "returned", returnedAt: NOW.toISOString(), receivedBy: ids.owner, cashRemitted: 4321 });
  const shortages = await db.selectFrom("shortages").selectAll().execute();
  expect(shortages).toEqual([]);
});

test("a receive leaves another trip with the same product as it was", async () => {
  const { db, ids } = desk;
  const lines = [{ productId: roundId, loaded: 5 }];
  const otherId = await insertTrip({ db, riderId: ids.rider2, status: "returning", lines });
  const tripId = await newTrip();

  const response = await send(tripId, { lines: [returned(roundId, 3, 2)], cashRemitted: 0 });

  const row = await readTripRow(otherId);
  const otherLines = await readLines(otherId);
  expect(response.statusCode).toBe(200);
  expect(row).toEqual(UNTOUCHED);
  expect(otherLines).toEqual([{ product_id: roundId, loaded: 5, returned_full: null, returned_empty: null }]);
});

test.each([
  { name: "only full ones", full: 2, empty: 0, movements: [[true, 2]] },
  { name: "only empty ones", full: 0, empty: 2, movements: [[false, 2]] },
  { name: "nothing", full: 0, empty: 0, movements: [] },
])("$name back writes $movements", async ({ full, empty, movements }) => {
  const tripId = await newTrip();

  const response = await send(tripId, { lines: [returned(roundId, full, empty)], cashRemitted: 0 });

  const written = await readMovements(tripId);
  expect(response.statusCode).toBe(200);
  expect(written.map((row) => [row.full, row.qty])).toEqual(movements);
});

test("a product sent twice keeps the last line and moves both, and a line left out stays empty", async () => {
  const tripId = await newTrip();

  await send(tripId, { lines: [returned(roundId, 1, 2), returned(roundId, 3, 4)], cashRemitted: 0 });

  const lines = await readLines(tripId);
  const movements = await readMovements(tripId);

  expect(lines).toEqual([
    { product_id: roundId, loaded: 5, returned_full: 3, returned_empty: 4 },
    { product_id: slimId, loaded: 4, returned_full: null, returned_empty: null },
    { product_id: boxId, loaded: 3, returned_full: null, returned_empty: null },
  ]);

  expect(movements.map((row) => [row.full, row.qty])).toEqual([
    [true, 1],
    [true, 3],
    [false, 2],
    [false, 4],
  ]);
});

test("a product that was switched off after the load out can be received", async () => {
  const { db } = desk;
  const tripId = await newTrip();
  await db.updateTable("products").set({ active: false }).where("id", "=", roundId).execute();

  const response = await send(tripId, { lines: [returned(roundId, 1, 0)], cashRemitted: 0 });

  await db.updateTable("products").set({ active: true }).where("id", "=", roundId).execute();
  expect(response.statusCode).toBe(200);
});

test("cash of 0 needs no drawer and keeps no session, also with one open", async () => {
  const { ids } = desk;
  const withoutId = await newTrip();
  const without = await send(withoutId, { lines: [returned(roundId)], cashRemitted: 0 });
  await openDrawer(ids.cashier);
  const withId = await newTrip();
  const withDrawer = await send(withId, { lines: [returned(roundId)], cashRemitted: 0 });

  const rows = [await readTripRow(withoutId), await readTripRow(withId)];

  expect([without.statusCode, withDrawer.statusCode]).toEqual([200, 200]);

  expect(rows).toMatchObject([
    { cash_remitted: 0, received_drawer_session_id: null },
    { cash_remitted: 0, received_drawer_session_id: null },
  ]);
});

test("cash without an open drawer of the caller saves nothing", async () => {
  await openDrawer(desk.ids.owner);
  const tripId = await newTrip();

  const response = await send(tripId, { lines: [returned(roundId, 1, 1)], cashRemitted: 1 });

  const row = await readTripRow(tripId);
  const movements = await readMovements(tripId);
  expect(response.statusCode).toBe(409);
  expect(response.json()).toEqual({ code: "drawer.not_open", message: "Open your drawer first." });
  expect(row).toEqual(UNTOUCHED);
  expect(movements).toEqual([]);
});

test("the drawer of the caller expects the cash of the trip", async () => {
  await openDrawer(desk.ids.cashier);
  const tripId = await newTrip();
  await send(tripId, { lines: [returned(roundId)], cashRemitted: 4321 });

  const response = await desk.send({ as: "cashier", fn: "get_current_drawer" });

  expect(response.json()).toMatchObject({ session: { expectedCash: 5321 } });
});

test.each(["open", "returned", "reconciled"] as const)("a trip that is %s is not received, before its products and drawer are checked", async (status) => {
  const tripId = await newTrip(status);

  const response = await send(tripId, { lines: [returned(UNKNOWN_ID)], cashRemitted: 5 });

  expect(response.statusCode).toBe(409);
  expect(response.json()).toEqual({ code: "trip.not_returning", message: "Only a trip the rider has ended can be received.", details: { status } });
});

test.each([
  { name: "an unknown id", id: UNKNOWN_ID },
  { name: "null", id: null },
])("$name is not found", async ({ id }) => {
  const response = await send(id, { lines: [returned(UNKNOWN_ID)], cashRemitted: 5 });

  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual({ code: "not_found", message: "Trip not found." });
});

test("a product that is not on the trip comes before the drawer", async () => {
  const { db } = desk;
  const otherId = await insertPricedProduct({ db, name: "Back other", amount: 100, containerType: "round" });
  await insertTrip({ db, riderId: desk.ids.rider2, status: "returning", lines: [{ productId: otherId, loaded: 1 }] });
  const tripId = await newTrip();

  const response = await send(tripId, { lines: [returned(roundId), returned(otherId)], cashRemitted: 5 });

  const row = await readTripRow(tripId);
  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ code: "reference.not_found", message: "Product is not on this trip.", details: { field: "lines" } });
  expect(row).toEqual(UNTOUCHED);
});

test.each<{ field: string; body: unknown }>([
  { field: "body", body: [] },
  { field: "lines", body: { lines: [], cashRemitted: -1 } },
  { field: "cashRemitted", body: { lines: [returned(UNKNOWN_ID)], cashRemitted: -1 } },
  { field: "cashRemitted", body: { lines: [returned(UNKNOWN_ID)], cashRemitted: 2_147_483_648 } },
])("a bad $field is invalid before the trip is looked for", async ({ field, body }) => {
  const response = await desk.send({ as: "cashier", fn: "receive_trip", payload: { id: UNKNOWN_ID, body } });

  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({ code: "validation", message: "Some fields are invalid.", details: { field } });
});

test.each(["returnedFull", "returnedEmpty"])("a %s above the integer limit fails and saves nothing", async (field) => {
  const tripId = await newTrip();
  const before = await countTripRows(desk.db);

  const response = await send(tripId, { lines: [{ ...returned(roundId, 1, 1), [field]: 2_147_483_648 }], cashRemitted: 0 });

  const after = await countTripRows(desk.db);
  const row = await readTripRow(tripId);
  expect(response.statusCode).toBe(500);
  expect(after).toEqual(before);
  expect(row).toEqual(UNTOUCHED);
});

test.each([
  { name: "full ones back", mode: "update", full: 1, empty: 0, isExpectedToWait: true },
  { name: "empty ones back", mode: "update", full: 0, empty: 1, isExpectedToWait: true },
  { name: "nothing back", mode: "update", full: 0, empty: 0, isExpectedToWait: false },
  { name: "full ones back", mode: "key share", full: 1, empty: 1, isExpectedToWait: false },
] as const)("a receive with $name beside a $mode of the type waits: $isExpectedToWait", async ({ mode, full, empty, isExpectedToWait }) => {
  const tripId = await newTrip();
  const held = await holdContainerType({ db: desk.db, code: "round", mode });

  const { isWaiting, response } = await sendWhileHeld({
    db: desk.db,
    held,
    send: () => send(tripId, { lines: [returned(roundId, full, empty)], cashRemitted: 0 }),
  });

  expect(isWaiting).toBe(isExpectedToWait);
  expect(response.statusCode).toBe(200);
});
