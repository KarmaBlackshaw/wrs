import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { holdTrip } from "../../support/holdTrip.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

let desk: Awaited<ReturnType<typeof openTripDesk>>;

beforeAll(async () => {
  desk = await openTripDesk();
  await desk.logIn("owner", "cashier");
});

beforeEach(async () => {
  await clearTrips(desk.db);
});

afterAll(async () => {
  await desk.close();
});

test("a shortage that waits for the receive of its trip sees the trip as received", async () => {
  const { db, ids } = desk;
  const productId = await insertPricedProduct({ db, name: "Race short", amount: 3500, containerType: "round" });
  const tripId = await insertTrip({ db, riderId: ids.rider1, status: "returning", lines: [{ productId, loaded: 1 }] });
  const held = await holdTrip({ db, id: tripId });

  const receive = () =>
    desk.send({
      as: "cashier",
      fn: "receive_trip",
      payload: { id: tripId, body: { lines: [{ productId, returnedFull: 0, returnedEmpty: 0 }], cashRemitted: 0 } },
    });

  const record = () => desk.send({ fn: "create_shortage", payload: { body: { source: "trip", refId: tripId, cash: 5, containers: 0 } } });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: receive, second: record });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a shortage that is recorded twice is stored once", async () => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, status: "returned" });
  const held = await holdTrip({ db, id: tripId });

  const record = (as: "owner" | "cashier") =>
    desk.send({ as, fn: "create_shortage", payload: { body: { source: "trip", refId: tripId, cash: 5, containers: 0 } } });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => record("owner"), second: () => record("cashier") });

  const stored = await db.selectFrom("shortages").select("id").execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "conflict", details: { shortageId: responses[0]?.json().id } });
  expect(stored).toEqual([{ id: responses[0]?.json().id }]);
});
