import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { holdTrip } from "../../support/holdTrip.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let roundId: string;

const reconcile = (id: string) => desk.send({ fn: "reconcile_trip", payload: { id } });

const receive = (id: string) =>
  desk.send({
    as: "cashier",
    fn: "receive_trip",
    payload: { id, body: { lines: [{ productId: roundId, returnedFull: 0, returnedEmpty: 0 }], cashRemitted: 0 } },
  });

const newTrip = (status: "returning" | "returned") => insertTrip({ db: desk.db, riderId: desk.ids.rider1, status, lines: [{ productId: roundId, loaded: 1 }] });

const readStatus = (id: string) => desk.db.selectFrom("trips").select("status").where("id", "=", id).executeTakeFirstOrThrow();

beforeAll(async () => {
  desk = await openTripDesk();
  await desk.logIn("owner", "cashier");
  roundId = await insertPricedProduct({ db: desk.db, name: "Race check", amount: 3500, containerType: "round" });
});

beforeEach(async () => {
  await clearTrips(desk.db);
});

afterAll(async () => {
  await desk.close();
});

test.each([
  { name: "a receive first", isReceiveFirst: true, statusCodes: [200, 200], status: "reconciled" },
  { name: "a reconcile first", isReceiveFirst: false, statusCodes: [409, 200], status: "returned" },
])("a reconcile during a receive, $name", async ({ isReceiveFirst, statusCodes, status }) => {
  const { db } = desk;
  const tripId = await newTrip("returning");
  const held = await holdTrip({ db, id: tripId });
  const calls = [() => receive(tripId), () => reconcile(tripId)] as const;

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: calls[isReceiveFirst ? 0 : 1],
    second: calls[isReceiveFirst ? 1 : 0],
  });

  const trip = await readStatus(tripId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual(statusCodes);
  expect(trip.status).toBe(status);
});

test("a trip that is reconciled twice is reconciled once", async () => {
  const { db } = desk;
  const tripId = await newTrip("returned");
  const held = await holdTrip({ db, id: tripId });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => reconcile(tripId), second: () => reconcile(tripId) });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "trip.not_returned", details: { status: "reconciled" } });
});
