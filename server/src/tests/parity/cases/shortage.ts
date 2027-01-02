import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { BAD_BODIES } from "./support/badBodies.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";
import { toShortageStatement } from "./support/toShortageStatement.ts";
import { toTripId } from "./support/toTripId.ts";
import { toTripStatements } from "./support/toTripStatements.ts";
import { TRIP_SHELF } from "./support/tripShelf.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor };

const NOW = "2026-06-15T04:00:00.000Z";
const UNKNOWN_TRIP_ID = toTripId(999);
const PERMISSIONS = ["trips.manage", "trips.dispatch"];

const RECEIVED = toTripStatements({ n: 1, status: "returned", cashRemitted: 0 });

const toBody = (changes: TJsonObject = {}): TJsonObject => ({ source: "trip", refId: toTripId(1), cash: 500, containers: 2, ...changes });

const toCase = (name: string, body: TJson, { setup = RECEIVED, actor = AS_CASHIER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: { body },
  setup: [...TRIP_SHELF, ...setup],
  now: NOW,
  ...actor,
});

const toFieldCase = (name: string, changes: TJsonObject) => toCase(name, toBody(changes));

const toWithout = (field: string): TJsonObject => Object.fromEntries(Object.entries(toBody()).filter(([key]) => key !== field));

const toStatusSetup = (status: "open" | "returning" | "returned" | "reconciled") => toTripStatements({ n: 1, status });

const CASES = [
  toCase("cash and containers on a received trip", toBody()),
  toCase("cash only", toBody({ containers: 0 })),
  toCase("containers only", toBody({ cash: 0 })),
  toCase("the most cash and containers", toBody({ cash: 2147483647, containers: 2147483647 })),
  toCase("a reconciled trip", toBody(), { setup: toStatusSetup("reconciled") }),
  toCase("an open trip", toBody(), { setup: toStatusSetup("open") }),
  toCase("a returning trip", toBody(), { setup: toStatusSetup("returning") }),
  toCase("an unknown trip", toBody({ refId: UNKNOWN_TRIP_ID })),
  toCase("a trip id in capitals", toBody({ refId: toTripId(1).toUpperCase() })),
  toCase("neither cash nor containers", toBody({ cash: 0, containers: 0 })),
  toCase("neither cash nor containers on an unknown trip", toBody({ cash: 0, containers: 0, refId: UNKNOWN_TRIP_ID })),
  toCase("already recorded", toBody(), { setup: [...RECEIVED, toShortageStatement({ n: 1, trip: 1 })] }),
  toCase("the oldest open one is named", toBody(), {
    setup: [
      ...RECEIVED,
      toShortageStatement({ n: 1, trip: 1, createdAt: "2026-06-03T00:00:00.000Z" }),
      toShortageStatement({ n: 2, trip: 1, createdAt: "2026-06-02T00:00:00.000Z" }),
      toShortageStatement({ n: 3, trip: 1, createdAt: "2026-06-01T00:00:00.000Z", isDismissed: true }),
    ],
  }),
  toCase("two of one instant name the lowest id", toBody(), {
    setup: [...RECEIVED, toShortageStatement({ n: 2, trip: 1 }), toShortageStatement({ n: 1, trip: 1 })],
  }),
  toCase("a dismissed one does not block", toBody(), { setup: [...RECEIVED, toShortageStatement({ n: 1, trip: 1, isDismissed: true })] }),
  toCase("a drawer shortage with the same reference does not block", toBody(), {
    setup: [...RECEIVED, toShortageStatement({ n: 1, trip: 1, source: "drawer" })],
  }),
  toCase("a shortage of another trip does not block", toBody(), { setup: [...RECEIVED, toShortageStatement({ n: 1, trip: 2 })] }),
  toCase("the status answers before an existing shortage", toBody(), { setup: [...toStatusSetup("open"), toShortageStatement({ n: 1, trip: 1 })] }),
  toCase("the owner records one", toBody(), { actor: AS_OWNER }),
  ...BAD_BODIES.map(([name, body]) => toCase(name, body)),
  toFieldCase("the source drawer", { source: "drawer" }),
  toFieldCase("an unknown source", { source: "shop" }),
  toFieldCase("a source in capitals", { source: "TRIP" }),
  toCase("no source", toWithout("source")),
  toCase("no trip id", toWithout("refId")),
  toCase("no cash", toWithout("cash")),
  toCase("no containers", toWithout("containers")),
  toFieldCase("a trip id that is no id", { refId: "trip" }),
  toFieldCase("a number as trip id", { refId: 1 }),
  toFieldCase("cash below zero", { cash: -1 }),
  toFieldCase("cash that is not whole", { cash: 1.5 }),
  toFieldCase("cash as text", { cash: "5" }),
  toFieldCase("null cash", { cash: null }),
  toFieldCase("containers below zero", { containers: -1 }),
  toFieldCase("containers that are not whole", { containers: 1.5 }),
  toFieldCase("containers as text", { containers: "2" }),
  toFieldCase("null containers", { containers: null }),
  toFieldCase("a bad source and trip id", { source: "shop", refId: "x" }),
  toFieldCase("a bad trip id and cash", { refId: "x", cash: -1 }),
  toFieldCase("a bad cash and containers", { cash: -1, containers: -1 }),
  toFieldCase("bad containers with an unknown trip", { containers: -1, refId: UNKNOWN_TRIP_ID }),
  ...toPermissionAccessCases({
    permissions: PERMISSIONS,
    call: (name, { actor, setup = [] }) => toCase(name, toBody(), { actor, setup: [...RECEIVED, ...setup] }),
  }),
  ...PERMISSIONS.map((code) =>
    toCase(`a holder of only ${code}`, toBody(), {
      actor: { actorId: WASHER_ID, workspace: code === "trips.dispatch" ? "cashier" : "owner" },
      setup: [...RECEIVED, ...toHolderStatements([code])],
    })
  ),
  toCase("without a permission and a bad body", {}, { actor: { actorId: WASHER_ID, workspace: "owner" }, setup: toHolderStatements(["trips.view"]) }),
];

const toRaceCall = (fn: string, args: TJsonObject, actor = AS_CASHIER): TRaceCall => ({ fn, args, now: NOW, ...actor });

const RECORD = toRaceCall("create_shortage", { body: toBody() });
const RECONCILE = toRaceCall("reconcile_trip", { id: toTripId(1) });
const RACE_SETUP = [...TRIP_SHELF, ...RECEIVED];

export const shortageCases: TCasesByFunction = {
  create_shortage: {
    ...rpcContract.create_shortage,
    cases: CASES,
    races: [
      { name: "two shortages for one trip", setup: RACE_SETUP, first: RECORD, second: toRaceCall("create_shortage", { body: toBody({ cash: 1 }) }, AS_OWNER) },
      { name: "a shortage before a reconcile", setup: RACE_SETUP, first: RECORD, second: RECONCILE },
      { name: "a reconcile before a shortage", setup: RACE_SETUP, first: RECONCILE, second: RECORD },
    ],
  },
};
