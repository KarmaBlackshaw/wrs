import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { fillStation } from "../../support/fillStation.ts";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { holdDrawer } from "../../support/holdDrawer.ts";
import { holdTrip } from "../../support/holdTrip.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk, type TTripUser } from "../../support/openTripDesk.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let roundId: string;
let tripId: string;
let drawerId: string;

const receive = (cashRemitted = 0, as: TTripUser = "cashier", returned = { returnedFull: 2, returnedEmpty: 3 }) =>
  desk.send({
    as,
    fn: "receive_trip",
    payload: { id: tripId, body: { lines: [{ productId: roundId, ...returned }], cashRemitted } },
  });

const close = () => desk.send({ as: "cashier", fn: "close_drawer", payload: { body: { countedCash: 5000 } } });

const readTrip = () => desk.db.selectFrom("trips").select(["status", "cash_remitted"]).where("id", "=", tripId).executeTakeFirstOrThrow();

const readMovements = () => desk.db.selectFrom("container_movements").select(["full", "qty"]).where("ref_id", "=", tripId).orderBy("qty").execute();

beforeAll(async () => {
  desk = await openTripDesk();
  await desk.logIn("owner", "cashier", "multi");
  roundId = await insertPricedProduct({ db: desk.db, name: "Race back", amount: 3500, containerType: "round" });
});

beforeEach(async () => {
  const { db, ids } = desk;
  await clearTrips(db);
  await db.deleteFrom("container_movements").execute();

  await db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  drawerId = randomUUID();
  await insertDrawerSession({ db, id: drawerId, cashierId: ids.cashier, openingCash: 1000 });
  tripId = await insertTrip({ db, riderId: ids.rider1, status: "returning", lines: [{ productId: roundId, loaded: 5 }] });
});

afterAll(async () => {
  await desk.close();
});

test("a trip that is received twice is received once", async () => {
  const { db } = desk;
  const held = await holdTrip({ db, id: tripId });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => receive(), second: () => receive() });

  const movements = await readMovements();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "trip.not_returning", details: { status: "returned" } });

  expect(movements).toEqual([
    { full: true, qty: 2 },
    { full: false, qty: 3 },
  ]);
});

test("a drawer that closes first takes no cash of the trip", async () => {
  const { db } = desk;
  const held = await holdDrawer({ db, id: drawerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: close, second: () => receive(700) });

  const trip = await readTrip();
  const movements = await readMovements();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "drawer.not_open" });
  expect(trip).toEqual({ status: "returning", cash_remitted: null });
  expect(movements).toEqual([]);
});

test("a drawer that closes after the receive counts its cash", async () => {
  const { db } = desk;
  const held = await holdDrawer({ db, id: drawerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => receive(700), second: close });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ expectedCash: 1700, variance: 3300 });
});

test.each([
  { name: "full and empty ones", returned: { returnedFull: 2, returnedEmpty: 3 } },
  { name: "only full ones", returned: { returnedFull: 2, returnedEmpty: 0 } },
  { name: "only empty ones", returned: { returnedFull: 0, returnedEmpty: 3 } },
])("a receiver with $name back who is loaded out at the same time does not deadlock", async ({ returned }) => {
  const { db, ids } = desk;
  await fillStation({ db, containerType: "round", full: 1 });
  const held = await holdContainerType({ db, code: "round", mode: "update" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => desk.send({ fn: "load_out_trip", payload: { body: { riderId: ids.multi, lines: [{ productId: roundId, loaded: 1 }] } } }),
    second: () => receive(0, "multi", returned),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a receive takes the drawer before the types, so a counter sale of the same drawer does not deadlock", async () => {
  const { db } = desk;
  const customerId = await insertBuyer({ db, isWaived: true });
  await fillStation({ db, containerType: "round", full: 1 });
  const held = await holdDrawer({ db, id: drawerId });

  const sell = () =>
    desk.send({
      as: "cashier",
      fn: "create_walk_in_sale",
      payload: { body: { customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] } },
    });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: sell, second: () => receive(700) });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a count during a receive sees the return", async () => {
  const { db } = desk;
  const held = await holdContainerType({ db, code: "round", mode: "update" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => receive(),
    second: () => desk.send({ fn: "create_counts", payload: { body: { counts: [{ containerType: "round", full: 0, empty: 0 }] } } }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject([{ expectedFull: 2, expectedEmpty: 3 }]);
});
