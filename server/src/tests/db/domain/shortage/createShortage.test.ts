import { randomUUID } from "node:crypto";
import type { TShortageBody } from "@wrs/contract/shortage";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { countTripRows } from "../../support/countTripRows.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openTripDesk } from "../../support/openTripDesk.ts";
import { runRpc } from "../../support/runRpc.ts";

const NOW = new Date("2026-06-30T17:00:00.123Z");
const UNKNOWN_ID = randomUUID();

let desk: Awaited<ReturnType<typeof openTripDesk>>;

const toBody = (refId: string, changes: { cash?: number; containers?: number } = {}): TShortageBody => ({
  source: "trip",
  refId,
  cash: 250,
  containers: 3,
  ...changes,
});

const send = (body: unknown) => desk.send({ as: "cashier", fn: "create_shortage", payload: { body } });

const newTrip = (status: "open" | "returning" | "returned" | "reconciled" = "returned") => insertTrip({ db: desk.db, riderId: desk.ids.rider1, status });

const readShortages = (refId: string) =>
  desk.db.selectFrom("shortages").select(["employee_id", "source", "cash", "containers", "created_at"]).where("ref_id", "=", refId).orderBy("cash").execute();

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

test("a shortage is recorded for the rider of the trip at the call time", async () => {
  const { db, ids } = desk;
  const tripId = await newTrip();

  const shortage = await runRpc({
    db,
    fn: "create_shortage",
    rawArgs: { body: toBody(tripId.toUpperCase()) },
    actorId: ids.owner,
    now: NOW,
  });

  const rows = await db.selectFrom("shortages").select(["id", "updated_at"]).execute();
  const [row] = rows;
  const stored = await readShortages(tripId);

  expect(stored).toEqual([{ employee_id: ids.rider1, source: "trip", cash: 250, containers: 3, created_at: NOW }]);

  expect(shortage).toEqual({
    id: row?.id,
    employeeId: ids.rider1,
    employeeName: "Mario Cruz",
    source: "trip",
    refId: tripId,
    cash: 250,
    containers: 3,
    status: "pending",
    excludedRunId: null,
    exclusionReason: null,
    deductedRunId: null,
    dismissedAt: null,
    dismissReason: null,
    dismissedById: null,
    dismissedByName: null,
    createdAt: NOW.toISOString(),
    updatedAt: row?.updated_at.toISOString(),
  });
});

test.each([
  { name: "cash only", status: "returned", cash: 5, containers: 0 },
  { name: "containers only", status: "returned", cash: 0, containers: 5 },
  { name: "a reconciled trip", status: "reconciled", cash: 2_147_483_647, containers: 2_147_483_647 },
] as const)("$name is recorded", async ({ status, cash, containers }) => {
  const tripId = await newTrip(status);

  const response = await send(toBody(tripId, { cash, containers }));

  const stored = await readShortages(tripId);
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ cash, containers, status: "pending" });
  expect(stored).toMatchObject([{ cash, containers }]);
});

test.each<{ field: string; body: () => unknown }>([
  { field: "body", body: () => [] },
  { field: "source", body: () => ({ source: "drawer", refId: "x", cash: 0, containers: 0 }) },
  { field: "refId", body: () => ({ source: "trip", refId: "x", cash: -1, containers: 0 }) },
  { field: "cash", body: () => ({ source: "trip", refId: UNKNOWN_ID, cash: -1, containers: -1 }) },
  { field: "containers", body: () => ({ source: "trip", refId: UNKNOWN_ID, cash: 0, containers: -1 }) },
])("a bad $field is invalid first", async ({ field, body }) => {
  const response = await send(body());

  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({ code: "validation", message: "Some fields are invalid.", details: { field } });
});

test("nothing short comes before an unknown trip", async () => {
  const response = await send(toBody(UNKNOWN_ID, { cash: 0, containers: 0 }));

  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ code: "validation", message: "A shortage needs cash or containers.", details: { field: "cash" } });
});

test("an unknown trip is a missing reference", async () => {
  const response = await send(toBody(UNKNOWN_ID));

  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ code: "reference.not_found", message: "Trip not found.", details: { field: "refId" } });
});

test.each(["open", "returning"] as const)("a trip that is %s takes no shortage, before an existing one is named", async (status) => {
  const tripId = await newTrip(status);
  await insertShortage({ db: desk.db, refId: tripId, employeeId: desk.ids.rider1 });

  const response = await send(toBody(tripId));

  const stored = await readShortages(tripId);
  expect(response.statusCode).toBe(409);
  expect(response.json()).toEqual({ code: "trip.not_returned", message: "A shortage can only be recorded on a received trip.", details: { status } });
  expect(stored).toHaveLength(1);
});

test.each([
  {
    name: "the older one",
    rows: (low: string, high: string) => [
      { id: low, createdAt: "2026-03-10T09:00:00.000Z" },
      { id: high, createdAt: "2026-03-10T08:00:00.000Z" },
    ],
    isHighNamed: true,
  },
  {
    name: "the lower id of two of one time",
    rows: (low: string, high: string) => [{ id: high }, { id: low }],
    isHighNamed: false,
  },
  {
    name: "the open one beside an older dismissed one",
    rows: (low: string, high: string) => [
      { id: low, createdAt: "2026-03-10T08:00:00.000Z", dismissedAt: "2026-03-10T10:00:00.000Z" },
      { id: high, createdAt: "2026-03-10T09:00:00.000Z" },
    ],
    isHighNamed: true,
  },
])("a second shortage names $name", async ({ rows, isHighNamed }) => {
  const { db, ids } = desk;
  const [low = "", high = ""] = [randomUUID(), randomUUID()].toSorted();
  const tripId = await newTrip();

  for (const row of rows(low, high)) {
    await insertShortage({ db, refId: tripId, employeeId: ids.rider1, ...row });
  }

  const response = await send(toBody(tripId));

  expect(response.statusCode).toBe(409);

  expect(response.json()).toEqual({
    code: "conflict",
    message: "A shortage is already recorded for this trip.",
    details: { shortageId: isHighNamed ? high : low },
  });
});

test("a dismissed one, one of a drawer and one of another trip do not block", async () => {
  const { db, ids } = desk;
  const tripId = await newTrip();
  const otherId = await newTrip();
  await insertShortage({ db, refId: tripId, employeeId: ids.rider1, dismissedAt: "2026-03-10T10:00:00.000Z" });
  await insertShortage({ db, refId: tripId, employeeId: ids.rider1, source: "drawer", cash: 2 });
  await insertShortage({ db, refId: otherId, employeeId: ids.rider1 });

  const response = await send(toBody(tripId));

  expect(response.statusCode).toBe(200);
});

test.each([
  { name: "left out of a pay run", toMark: (runId: string) => ({ excludedRunId: runId }) },
  { name: "already deducted in a pay run", toMark: (runId: string) => ({ deductedRunId: runId }) },
])("a shortage that is $name still blocks, and a dismissed one beside it does not count", async ({ toMark }) => {
  const { db, ids } = desk;
  const tripId = await newTrip();
  const runId = await insertPayRun({ db, periodStart: "2026-03-02", periodEnd: "2026-03-08" });
  const shortageId = randomUUID();
  const shared = { db, refId: tripId, employeeId: ids.rider1 };
  await insertShortage({ ...shared, cash: 7, createdAt: "2026-03-10T08:00:00.000Z", dismissedAt: "2026-03-10T10:00:00.000Z" });
  await insertShortage({ ...shared, ...toMark(runId), id: shortageId, cash: 11, createdAt: "2026-03-10T09:00:00.000Z" });

  const response = await send(toBody(tripId));

  const stored = await readShortages(tripId);
  expect(response.statusCode).toBe(409);
  expect(response.json()).toEqual({ code: "conflict", message: "A shortage is already recorded for this trip.", details: { shortageId } });
  expect(stored.map(({ cash }) => cash)).toEqual([7, 11]);
});

test.each(["cash", "containers"] as const)("a %s above the integer limit saves nothing", async (field) => {
  const tripId = await newTrip();
  const before = await countTripRows(desk.db);

  const response = await send(toBody(tripId, { [field]: 2_147_483_648 }));

  const after = await countTripRows(desk.db);
  expect(response.statusCode).toBe(field === "cash" ? 400 : 500);
  expect(after).toEqual(before);
});
