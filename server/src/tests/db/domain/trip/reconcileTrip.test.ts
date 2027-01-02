import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runRpc } from "../../support/runRpc.ts";

const NOW = new Date("2026-06-30T17:00:00.123Z");

let desk: Awaited<ReturnType<typeof openTripDesk>>;

const send = (id: string | null) => desk.send({ as: "cashier", fn: "reconcile_trip", payload: { id } });

const readTripRow = (id: string) =>
  desk.db.selectFrom("trips").select(["status", "reconciled_by", "reconciled_at", "received_by"]).where("id", "=", id).executeTakeFirstOrThrow();

beforeAll(async () => {
  desk = await openTripDesk();
  await desk.logIn("cashier");
});

beforeEach(async () => {
  await clearTrips(desk.db);
});

afterAll(async () => {
  await desk.close();
});

test("a received trip is reconciled by the caller at the call time, and only that trip", async () => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, status: "returned", receivedBy: ids.multi });
  const otherId = await insertTrip({ db, riderId: ids.rider2, status: "returned" });

  const trip = await runRpc({ db, fn: "reconcile_trip", rawArgs: { id: tripId.toUpperCase() }, actorId: ids.owner, now: NOW });

  const row = await readTripRow(tripId);
  const other = await readTripRow(otherId);
  expect(row).toEqual({ status: "reconciled", reconciled_by: ids.owner, reconciled_at: NOW, received_by: ids.multi });
  expect(other).toEqual({ status: "returned", reconciled_by: null, reconciled_at: null, received_by: null });
  expect(trip).toMatchObject({ id: tripId, status: "reconciled", reconciledBy: ids.owner, reconciledByName: "Demo Owner", reconciledAt: NOW.toISOString() });
});

test.each(["open", "returning", "reconciled"] as const)("a trip that is %s is not reconciled", async (status) => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, status });

  const response = await send(tripId);

  const row = await readTripRow(tripId);
  expect(response.statusCode).toBe(409);
  expect(response.json()).toEqual({ code: "trip.not_returned", message: "Only a received trip can be reconciled.", details: { status } });
  expect(row).toMatchObject({ status, reconciled_by: null });
});

test("a second reconcile is refused and keeps the first", async () => {
  const { db, ids } = desk;
  const tripId = await insertTrip({ db, riderId: ids.rider1, status: "returned" });
  await send(tripId);

  const second = await send(tripId);

  const row = await readTripRow(tripId);
  expect(second.json()).toMatchObject({ code: "trip.not_returned", details: { status: "reconciled" } });
  expect(row.reconciled_by).toBe(ids.cashier);
});

test.each([
  { name: "an unknown id", id: randomUUID() },
  { name: "null", id: null },
])("$name is not found", async ({ id }) => {
  const response = await send(id);

  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual({ code: "not_found", message: "Trip not found." });
});
