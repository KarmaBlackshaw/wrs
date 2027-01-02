import type { TLoadOutBody } from "@wrs/contract/trip";
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { countTripRows } from "../../support/countTripRows.ts";
import { fillStation } from "../../support/fillStation.ts";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { holdEmployee } from "../../support/holdEmployee.ts";
import { holdProduct } from "../../support/holdProduct.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runRpc } from "../../support/runRpc.ts";
import { sendWhileHeld } from "../../support/sendWhileHeld.ts";
import { setActive } from "../../support/setActive.ts";

const NOW = new Date("2026-06-30T17:00:00.123Z");
const UNKNOWN_ID = "ABCDEF00-0B0D-4C1E-9D3A-5F0000000001";

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let roundId: string;
let slimId: string;
let lockedId: string;
let boxId: string;
let inactiveId: string;

const line = (productId: string, loaded = 1) => ({ productId, loaded });

const send = (body: object) => desk.send({ fn: "load_out_trip", payload: { body } });

const loadNow = (body: TLoadOutBody) => runRpc({ db: desk.db, fn: "load_out_trip", rawArgs: { body }, actorId: desk.ids.owner, now: NOW });

const readMovements = () =>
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
      "ref_id",
      "reason",
      "created_by",
      "created_at",
    ])
    .where("created_at", "=", NOW)
    .orderBy("container_type")
    .orderBy("type")
    .orderBy("qty")
    .execute();

beforeAll(async () => {
  desk = await openTripDesk();
  const { db } = desk;
  await desk.logIn("owner");
  await db.insertInto("container_types").values({ code: "jug", deliverable: false, deposit_amount: 1 }).execute();
  await db.updateTable("container_types").set({ deliverable: true }).where("code", "=", "slim").execute();
  roundId = await insertPricedProduct({ db, name: "Trip round", amount: 3500, containerType: "round" });
  slimId = await insertPricedProduct({ db, name: "Trip slim", amount: 2500, containerType: "slim" });
  lockedId = await insertPricedProduct({ db, name: "Trip jug", amount: 100 });
  await db.updateTable("products").set({ container_type: "jug" }).where("id", "=", lockedId).execute();
  boxId = await insertPricedProduct({ db, name: "Trip box", amount: 100 });
  inactiveId = await insertPricedProduct({ db, name: "Trip old", amount: 100, containerType: "round" });
  await db.updateTable("products").set({ active: false }).where("id", "=", inactiveId).execute();
});

beforeEach(async () => {
  await clearTrips(desk.db);
  await desk.db.deleteFrom("container_movements").execute();
  await fillStation({ db: desk.db, containerType: "round", full: 10 });
  await fillStation({ db: desk.db, containerType: "slim", full: 10 });
});

afterAll(async () => {
  await desk.close();
});

test("a load out writes the trip, its lines and the movements to the rider at the call time", async () => {
  const { db, ids } = desk;

  const trip = await loadNow({ riderId: ids.rider1.toUpperCase(), lines: [line(slimId.toUpperCase(), 2), line(roundId, 3)] });

  const trips = await db.selectFrom("trips").selectAll().execute();
  const [row] = trips;
  const tripId = row?.id;
  const lines = await db.selectFrom("trip_lines").selectAll().orderBy("loaded").execute();
  const movements = await readMovements();

  expect(trips).toEqual([
    {
      id: tripId,
      rider_id: ids.rider1,
      created_by: ids.owner,
      status: "open",
      loaded_at: NOW,
      created_at: NOW,
      updated_at: expect.any(Date),
      ended_at: null,
      returned_at: null,
      cash_remitted: null,
      received_by: null,
      received_drawer_session_id: null,
      reconciled_by: null,
      reconciled_at: null,
    },
  ]);

  expect(lines).toEqual([
    { trip_id: tripId, product_id: slimId, loaded: 2, returned_full: null, returned_empty: null },
    { trip_id: tripId, product_id: roundId, loaded: 3, returned_full: null, returned_empty: null },
  ]);

  const common = {
    type: "to_rider",
    full: true,
    from_location: "station",
    to_location: "rider",
    rider_id: ids.rider1,
    customer_id: null,
    ref_type: "trip",
    ref_id: tripId,
    reason: null,
    created_by: ids.owner,
    created_at: NOW,
  };

  expect(movements).toEqual([
    { ...common, container_type: "round", qty: 3 },
    { ...common, container_type: "slim", qty: 2 },
  ]);

  expect(trip).toMatchObject({
    id: tripId,
    riderId: ids.rider1,
    createdBy: ids.owner,
    status: "open",
    loadedAt: NOW.toISOString(),
    lines: [
      { productId: roundId, loaded: 3, unitPrice: 3500 },
      { productId: slimId, loaded: 2, unitPrice: 2500 },
    ],
    deliveries: [],
    hasShortage: false,
  });
});

test("empty ones are filled first, without a rider on that movement", async () => {
  const { db, ids } = desk;
  await db.deleteFrom("container_movements").execute();
  await fillStation({ db, containerType: "round", full: 2, empty: 3 });

  await loadNow({ riderId: ids.rider1, lines: [line(roundId, 4)] });

  const movements = await readMovements();

  expect(movements).toMatchObject([
    { type: "to_rider", qty: 4, full: true, from_location: "station", to_location: "rider", rider_id: ids.rider1 },
    { type: "filled", qty: 2, full: true, from_location: "station", to_location: "station", rider_id: null },
  ]);
});

test("the second line of one type sees the draw of the first", async () => {
  const { db } = desk;
  const twinId = await insertPricedProduct({ db, name: "Trip twin", amount: 100, containerType: "round" });
  const before = await countTripRows(db);

  const response = await send({ riderId: desk.ids.rider1, lines: [line(roundId, 6), line(twinId, 5)] });

  const after = await countTripRows(db);
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "container.station_short", details: { containerType: "round", available: 4 } });
  expect(after).toEqual(before);
});

test.each([
  { name: "exactly what is there", loaded: 10, statusCode: 200 },
  { name: "one more", loaded: 11, statusCode: 422 },
])("loading $name", async ({ loaded, statusCode }) => {
  const response = await send({ riderId: desk.ids.rider1, lines: [line(roundId, loaded)] });

  expect(response.statusCode).toBe(statusCode);
});

test("a short second type saves nothing, and the types are drawn in type order", async () => {
  const { db, ids } = desk;
  await db.deleteFrom("container_movements").where("container_type", "=", "slim").execute();
  await fillStation({ db, containerType: "slim", full: 1 });
  const before = await countTripRows(db);

  const second = await send({ riderId: ids.rider1, lines: [line(roundId, 10), line(slimId, 2)] });
  const both = await send({ riderId: ids.rider1, lines: [line(slimId, 2), line(roundId, 11)] });

  const after = await countTripRows(db);

  expect(second.json()).toEqual({
    code: "container.station_short",
    message: "Station holds only 1 slim container(s).",
    details: { containerType: "slim", available: 1 },
  });

  expect(both.json()).toMatchObject({ details: { containerType: "round", available: 10 } });
  expect(after).toEqual(before);
});

test("a station below zero answers the negative stock", async () => {
  const { db, ids } = desk;
  await db.deleteFrom("container_movements").execute();

  await insertMovementRow({
    db,
    createdBy: ids.owner,
    type: "to_rider",
    containerType: "round",
    qty: 2,
    isFull: true,
    from: "station",
    to: "external",
  });

  const response = await send({ riderId: ids.rider1, lines: [line(roundId, 1)] });

  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "container.station_short", details: { containerType: "round", available: -2 } });
});

test.each<{ name: string; toBody: () => object; field: string }>([
  { name: "a body that is not an object", toBody: () => [], field: "body" },
  { name: "a bad rider and no lines", toBody: () => ({ riderId: "x", lines: [] }), field: "riderId" },
  { name: "a repeated product with nothing loaded", toBody: () => ({ riderId: UNKNOWN_ID, lines: [line(roundId, 0), line(roundId)] }), field: "lines" },
])("$name is invalid first", async ({ toBody, field }) => {
  const response = await send(toBody());

  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({ code: "validation", message: "Some fields are invalid.", details: { field } });
});

const REPEATED = { code: "validation", message: "Each product can appear only once.", details: { field: "lines" } };
const NO_RIDER = { code: "reference.not_found", message: "Rider not found.", details: { field: "riderId" } };

test.each<{ name: string; toBody: () => TLoadOutBody; toError: () => object }>([
  {
    name: "a repeated unknown product comes before an unknown rider",
    toBody: () => ({ riderId: UNKNOWN_ID, lines: [line(UNKNOWN_ID), line(UNKNOWN_ID)] }),
    toError: () => REPEATED,
  },
  {
    name: "one product in two letter cases is repeated",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(roundId), line(roundId.toUpperCase())] }),
    toError: () => REPEATED,
  },
  { name: "an unknown rider comes before an unknown product", toBody: () => ({ riderId: UNKNOWN_ID, lines: [line(UNKNOWN_ID)] }), toError: () => NO_RIDER },
  { name: "a person without trips.drive is no rider", toBody: () => ({ riderId: desk.ids.washer, lines: [line(roundId)] }), toError: () => NO_RIDER },
  {
    name: "an unknown product answers the id in lower case",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(roundId), line(UNKNOWN_ID)] }),
    toError: () => ({
      code: "reference.not_found",
      message: "Product not found.",
      details: { field: "lines", productId: UNKNOWN_ID.toLowerCase() },
    }),
  },
  {
    name: "an inactive product is not found",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(inactiveId)] }),
    toError: () => ({ code: "reference.not_found", message: "Product not found.", details: { field: "lines", productId: inactiveId } }),
  },
  {
    name: "a product without a container cannot go",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(boxId)] }),
    toError: () => ({ code: "product.not_deliverable", message: "Trip box can't go on a trip.", details: { productId: boxId } }),
  },
  {
    name: "a type that is not deliverable cannot go",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(lockedId.toUpperCase())] }),
    toError: () => ({ code: "product.not_deliverable", message: "Trip jug can't go on a trip.", details: { productId: lockedId } }),
  },
  {
    name: "a product that cannot go on line 1 comes before an unknown one",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(boxId), line(UNKNOWN_ID)] }),
    toError: () => ({ code: "product.not_deliverable" }),
  },
  {
    name: "an unknown product on line 1 comes before one that cannot go",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(UNKNOWN_ID), line(boxId)] }),
    toError: () => ({ code: "reference.not_found", message: "Product not found." }),
  },
  {
    name: "a product that cannot go comes before a short station",
    toBody: () => ({ riderId: desk.ids.rider1, lines: [line(roundId, 99), line(boxId)] }),
    toError: () => ({ code: "product.not_deliverable" }),
  },
])("$name", async ({ toBody, toError }) => {
  const before = await countTripRows(desk.db);

  const response = await send(toBody());

  const after = await countTripRows(desk.db);
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject(toError());
  expect(after).toEqual(before);
});

test("an inactive rider is no rider", async () => {
  const { db, ids } = desk;
  await setActive({ db, employeeId: ids.rider2, isActive: false });
  onTestFinished(() => setActive({ db, employeeId: ids.rider2, isActive: true }));

  const response = await send({ riderId: ids.rider2, lines: [line(roundId)] });

  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual(NO_RIDER);
});

test.each(["open", "returning"] as const)("a rider with a trip that is %s cannot load out, before any line is checked", async (status) => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, status });

  const response = await send({ riderId: ids.rider1, lines: [line(UNKNOWN_ID)] });

  expect(response.statusCode).toBe(409);
  expect(response.json()).toEqual({ code: "trip.open_exists", message: "This rider already has a trip in progress.", details: { tripId } });
});

test.each(["returned", "reconciled"] as const)("a rider whose trip is %s can load out", async (status) => {
  const { db, ids } = desk;
  await insertTrip({ db, riderId: ids.rider1, status });
  await insertTrip({ db, riderId: ids.rider2, status: "open" });

  const response = await send({ riderId: ids.rider1, lines: [line(roundId)] });

  expect(response.statusCode).toBe(200);
});

test("a person without trips.drive who has a trip is still no rider", async () => {
  const { db, ids } = desk;
  await insertTrip({ db, riderId: ids.washer });

  const response = await send({ riderId: ids.washer, lines: [line(roundId)] });

  expect(response.json()).toEqual(NO_RIDER);
});

test("a loaded number above the integer limit fails and saves nothing", async () => {
  const before = await countTripRows(desk.db);

  const response = await send({ riderId: desk.ids.rider1, lines: [line(roundId, 2_147_483_648)] });

  const after = await countTripRows(desk.db);
  expect(response.statusCode).toBe(500);
  expect(after).toEqual(before);
});

test.each([
  { mode: "key share", isExpectedToWait: false },
  { mode: "update", isExpectedToWait: true },
] as const)("a load out beside a $mode of its product waits: $isExpectedToWait", async ({ mode, isExpectedToWait }) => {
  const { db, ids } = desk;

  const held = mode === "key share" ? await holdProduct({ db, id: roundId }) : await holdTransaction(db);

  if (mode === "update") {
    await held.selectFrom("products").select("id").where("id", "=", roundId).forUpdate().execute();
  }

  const { isWaiting, response } = await sendWhileHeld({ db, held, send: () => send({ riderId: ids.rider1, lines: [line(roundId)] }) });

  expect(isWaiting).toBe(isExpectedToWait);
  expect(response.statusCode).toBe(200);
});

test("a product that is switched off while the load out waits for it is not found", async () => {
  const { db, ids } = desk;
  const held = await holdTransaction(db);
  await held.updateTable("products").set({ active: false }).where("id", "=", slimId).execute();
  await held.selectFrom("products").select("id").where("id", "=", slimId).forUpdate().execute();

  onTestFinished(async () => {
    await db.updateTable("products").set({ active: true }).where("id", "=", slimId).execute();
  });

  const { isWaiting, response } = await sendWhileHeld({ db, held, send: () => send({ riderId: ids.rider1, lines: [line(slimId)] }) });

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "reference.not_found", details: { productId: slimId } });
});

test("a load out waits for another use of the type of every line", async () => {
  const { db, ids } = desk;
  const held = await holdContainerType({ db, code: "slim", mode: "key share" });

  const { isWaiting, response } = await sendWhileHeld({
    db,
    held,
    send: () => send({ riderId: ids.rider1, lines: [line(roundId), line(slimId)] }),
  });

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(200);
});

test("a person who cannot drive is refused without waiting for his row", async () => {
  const { db, ids } = desk;
  const held = await holdEmployee({ db, id: ids.washer, mode: "update" });

  const { isWaiting, response } = await sendWhileHeld({ db, held, send: () => send({ riderId: ids.washer, lines: [line(roundId)] }) });

  expect(isWaiting).toBe(false);
  expect(response.json()).toEqual(NO_RIDER);
});
