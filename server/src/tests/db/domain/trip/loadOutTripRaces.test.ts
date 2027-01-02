import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { fillStation } from "../../support/fillStation.ts";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { holdEmployee } from "../../support/holdEmployee.ts";
import { holdProduct } from "../../support/holdProduct.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { openTripDesk, type TTripUser } from "../../support/openTripDesk.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { sendWhileHeld } from "../../support/sendWhileHeld.ts";
import { setActive } from "../../support/setActive.ts";
import { startTracked } from "../../support/startTracked.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let firstSlimId: string;
let roundId: string;
let slimId: string;

const line = (productId: string, loaded = 1) => ({ productId, loaded });

const loadOut = (user: TTripUser, ...productIds: string[]) =>
  desk.send({ fn: "load_out_trip", payload: { body: { riderId: desk.ids[user], lines: productIds.map((productId) => line(productId)) } } });

const readTrips = () => desk.db.selectFrom("trips").select("rider_id").orderBy("rider_id").execute();

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  await desk.logIn("owner", "multi");
  await db.updateTable("container_types").set({ deliverable: true }).where("code", "=", "slim").execute();
  await db.updateTable("customers").set({ rider_id: null }).where("rider_id", "=", ids.rider2).execute();
  firstSlimId = await insertPricedProduct({ db, name: "Race first slim", amount: 2000, containerType: "slim" });
  roundId = await insertPricedProduct({ db, name: "Race round", amount: 3500, containerType: "round" });
  slimId = await insertPricedProduct({ db, name: "Race slim", amount: 2500, containerType: "slim" });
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

  await insertDrawerSession({ db, id: randomUUID(), cashierId: ids.multi });
  await fillStation({ db, containerType: "round", full: 5 });
  await fillStation({ db, containerType: "slim", full: 5 });
});

afterAll(async () => {
  await desk.close();
});

test("two load outs of one rider with other types make one trip", async () => {
  const { db, ids } = desk;
  const held = await holdEmployee({ db, id: ids.rider1 });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => loadOut("rider1", roundId),
    second: () => loadOut("rider1", slimId),
  });

  const trips = await readTrips();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "trip.open_exists", details: { tripId: responses[0]?.json().id } });
  expect(trips).toEqual([{ rider_id: ids.rider1 }]);
});

test("the second of two load outs for the last containers sees the first", async () => {
  const { db, ids } = desk;
  const held = await holdContainerType({ db, code: "round", mode: "key share" });
  const load = (user: TTripUser) => desk.send({ fn: "load_out_trip", payload: { body: { riderId: ids[user], lines: [line(roundId, 5)] } } });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => load("rider1"), second: () => load("rider2") });

  const trips = await readTrips();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);
  expect(responses[1]?.json()).toMatchObject({ code: "container.station_short", details: { containerType: "round", available: 0 } });
  expect(trips).toEqual([{ rider_id: ids.rider1 }]);
});

test("two load outs that send their types in another order are both saved", async () => {
  const { db } = desk;
  const held = await holdContainerType({ db, code: "slim", mode: "key share" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => loadOut("rider1", firstSlimId, roundId),
    second: () => loadOut("rider2", roundId, slimId),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test.each(["the sale", "the load out"])("a rider who sells at the counter while loaded out, %s first", async (firstCall) => {
  const { db } = desk;
  const customerId = await insertBuyer({ db, isWaived: true });
  const held = await holdContainerType({ db, code: "round", mode: "key share" });

  const sell = () =>
    desk.send({
      as: "multi",
      fn: "create_walk_in_sale",
      payload: { body: { customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] } },
    });

  const load = () => loadOut("multi", roundId);
  const isSaleFirst = firstCall === "the sale";

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: isSaleFirst ? sell : load, second: isSaleFirst ? load : sell });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a load out takes its products before its types, so a product update waits for it", async () => {
  const { db, ids } = desk;
  const held = await holdEmployee({ db, id: ids.rider1 });

  onTestFinished(async () => {
    await db.updateTable("products").set({ container_type: "slim" }).where("id", "=", slimId).execute();
  });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => loadOut("rider1", roundId, slimId),
    second: () => desk.send({ fn: "update_product", payload: { id: slimId, body: { containerType: "round" } } }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a load out locks its products by id, not in the order they were stored", async () => {
  const { db, ids } = desk;
  const laterId = "f0000000-0000-4000-8000-0000000000a1";
  const earlierId = "01000000-0000-4000-8000-0000000000a2";
  await insertProduct({ db, id: laterId, name: "Race stored first", containerType: "round" });
  await insertProduct({ db, id: earlierId, name: "Race stored second", containerType: "round" });
  const held = await holdProduct({ db, id: earlierId, mode: "update" });
  const call = startTracked(() => loadOut("rider1", laterId, earlierId));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });

  try {
    await held.selectFrom("products").select("id").where("id", "=", laterId).forUpdate().noWait().execute();
  } finally {
    await held.rollback().execute();
  }

  const response = await call.result;

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(200);
  const trips = await readTrips();
  expect(trips).toEqual([{ rider_id: ids.rider1 }]);
});

const deactivate = () => desk.send({ fn: "update_employee", payload: { id: desk.ids.rider1, body: { active: false } } });

const reactivate = () => setActive({ db: desk.db, employeeId: desk.ids.rider1, isActive: true });

test("a rider who is made inactive while the load out waits for him is not found", async () => {
  const { db, ids } = desk;
  const held = await holdEmployee({ db, id: ids.rider1 });
  onTestFinished(reactivate);

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: deactivate, second: () => loadOut("rider1", roundId) });

  const trips = await readTrips();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);
  expect(responses[1]?.json()).toMatchObject({ code: "reference.not_found", message: "Rider not found." });
  expect(trips).toEqual([]);
});

test("a rider who is made inactive after the load out keeps his trip", async () => {
  const { db, ids } = desk;
  const held = await holdEmployee({ db, id: ids.rider1 });
  onTestFinished(reactivate);

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => loadOut("rider1", roundId), second: deactivate });

  const trips = await readTrips();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(trips).toEqual([{ rider_id: ids.rider1 }]);
});

test("a rider who is made absent while the load out waits for him is loaded out", async () => {
  const { db, ids } = desk;
  const held = await holdEmployee({ db, id: ids.rider2 });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => desk.send({ fn: "create_absence", payload: { body: { employeeId: ids.rider2, from: "2030-01-07", to: "2030-01-08", coverage: [] } } }),
    second: () => loadOut("rider2", roundId),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a rider who loses trips.drive while the load out waits for him is loaded out", async () => {
  const { db, ids } = desk;
  const held = await holdEmployee({ db, id: ids.rider1 });
  await held.insertInto("employee_permission_overrides").values({ employee_id: ids.rider1, permission: "trips.drive", effect: "remove" }).execute();

  onTestFinished(async () => {
    await db.deleteFrom("employee_permission_overrides").where("employee_id", "=", ids.rider1).execute();
  });

  const { isWaiting, response } = await sendWhileHeld({ db, held, send: () => loadOut("rider1", roundId) });

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(200);
});
