import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { BAD_BODIES } from "./support/badBodies.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { CLEAR_ABSENCES } from "./support/clearAbsences.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toContainerMovementStatement } from "./support/toContainerMovementStatement.ts";
import { toDeliveryLineStatement } from "./support/toDeliveryLineStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";
import { toStationStockStatement } from "./support/toStationStockStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toTripId } from "./support/toTripId.ts";
import { toTripPaymentStatement } from "./support/toTripPaymentStatement.ts";
import { toTripStatements } from "./support/toTripStatements.ts";
import { TRIP_SHELF } from "./support/tripShelf.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor };
type TLoadLine = { product: number; loaded?: number };
type TReturnLine = { product: number; full?: number; empty?: number };

const NOW = "2026-06-15T04:00:00.000Z";
const UNKNOWN_TRIP_ID = toTripId(999);
const UNKNOWN_PRODUCT_ID = "00000000-0000-4000-a900-0000000000ff";
const AS_MULTI = { actorId: MULTI_ID, workspace: "cashier" };
const HOLDER_ACTOR = { actorId: WASHER_ID, workspace: "cashier" };

const ROUND = 1;
const SLIM = 2;
const ICE = 3;
const BOTTLE = 4;
const INACTIVE = 5;
const ALPHA = 6;

const SLIM_DELIVERABLE = "update public.container_types set deliverable = true where code = 'slim'";
const ROUND_NOT_DELIVERABLE = "update public.container_types set deliverable = false where code = 'round'";

const toEmployeeInactive = (id: string) => `update public.employees set active = false where id = '${id}'`;

const toLoadLine = ({ product, loaded = 1 }: TLoadLine): TJsonObject => ({ productId: toStockProductId(product), loaded });

const toLoadBody = (lines: readonly TLoadLine[], riderId: string = RIDER_ID): TJsonObject => ({ riderId, lines: lines.map(toLoadLine) });

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_CASHIER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup: [...TRIP_SHELF, ...setup],
  now: NOW,
  ...actor,
});

const toLoadCase = (name: string, body: TJson, options: TCaseOptions = {}) => toCase(name, { body }, options);

const ONE_ROUND = [{ product: ROUND }];

const toOpen = (status: "open" | "returning" | "returned" | "reconciled", riderId = RIDER_ID) => toTripStatements({ n: 1, status, riderId });

const toLent = (qty: number, containerType = "round") => toContainerMovementStatement({ n: 1, customer: 1, qty, containerType });

const toRawLines = (name: string, lines: TJson) => toLoadCase(name, { riderId: RIDER_ID, lines });

const toRawLine = (name: string, changes: TJsonObject) => toRawLines(name, [{ ...toLoadLine({ product: ROUND }), ...changes }]);

const LOAD_CASES = [
  toLoadCase("two round lines", toLoadBody([{ product: ROUND, loaded: 2 }, { product: BOTTLE }])),
  toLoadCase(
    "both types in the order of the codes",
    toLoadBody([
      { product: SLIM, loaded: 2 },
      { product: ROUND, loaded: 2 },
    ]),
    { setup: [SLIM_DELIVERABLE] }
  ),
  toLoadCase("the owner loads out", toLoadBody(ONE_ROUND), { actor: AS_OWNER }),
  toLoadCase("the owner as the rider", toLoadBody(ONE_ROUND, OWNER_ID), { actor: AS_OWNER }),
  toLoadCase("an employee loads out for themself", toLoadBody(ONE_ROUND, MULTI_ID), { actor: AS_MULTI }),
  toLoadCase("the second rider", toLoadBody(ONE_ROUND, SECOND_RIDER_ID), { setup: toOpen("open") }),
  toLoadCase("a washer with the drive permission", toLoadBody(ONE_ROUND, WASHER_ID), {
    setup: toOverrideStatements({ employeeId: WASHER_ID, effect: "grant", codes: ["trips.drive"] }),
  }),
  toLoadCase("ids in capitals", toLoadBody(ONE_ROUND, MULTI_ID.toUpperCase())),
  toRawLines("a product id in capitals", [{ productId: toStockProductId(ROUND).toUpperCase(), loaded: 1 }]),
  toLoadCase("exactly the full ones", toLoadBody([{ product: ROUND, loaded: 5 }])),
  toLoadCase("empty ones are filled first", toLoadBody([{ product: ROUND, loaded: 6 }])),
  toLoadCase("everything the station holds", toLoadBody([{ product: ROUND, loaded: 8 }])),
  toLoadCase("one more than the station holds", toLoadBody([{ product: ROUND, loaded: 9 }])),
  toLoadCase("the most a line can load", toLoadBody([{ product: ROUND, loaded: 2147483647 }])),
  toLoadCase(
    "two products of one type fill on the second",
    toLoadBody([
      { product: ROUND, loaded: 4 },
      { product: BOTTLE, loaded: 3 },
    ])
  ),
  toLoadCase(
    "the second product of one type is short",
    toLoadBody([
      { product: ROUND, loaded: 5 },
      { product: BOTTLE, loaded: 4 },
    ])
  ),
  toLoadCase(
    "the other sent order of one type",
    toLoadBody([
      { product: BOTTLE, loaded: 5 },
      { product: ROUND, loaded: 4 },
    ])
  ),
  toLoadCase("the later type is short", toLoadBody([{ product: ROUND }, { product: SLIM, loaded: 7 }]), { setup: [SLIM_DELIVERABLE] }),
  toLoadCase(
    "both types are short, round answers",
    toLoadBody([
      { product: SLIM, loaded: 7 },
      { product: ROUND, loaded: 9 },
    ]),
    { setup: [SLIM_DELIVERABLE] }
  ),
  toLoadCase("a station below zero", toLoadBody(ONE_ROUND), { setup: [toLent(10)] }),
  toLoadCase("full below zero and enough empty", toLoadBody([{ product: ROUND, loaded: 1 }]), {
    setup: [toLent(6), toStationStockStatement({ n: 5, qty: 4, isFull: false })],
  }),
  toLoadCase("no stock at all", toLoadBody(ONE_ROUND), { setup: ["delete from public.container_movements"] }),
  ...BAD_BODIES.map(([name, body]) => toLoadCase(name, body)),
  toLoadCase("no rider", { lines: [toLoadLine({ product: ROUND })] }),
  toLoadCase("a rider id that is no id", toLoadBody(ONE_ROUND, "rider")),
  toLoadCase("a number as rider id", { riderId: 3, lines: [toLoadLine({ product: ROUND })] }),
  toLoadCase("a bad rider and no lines", { riderId: "x", lines: [] }),
  toLoadCase("no lines", { riderId: RIDER_ID }),
  toRawLines("an empty list of lines", []),
  toRawLines("lines that are not a list", "lines"),
  toRawLines("a line that is not an object", [1]),
  toRawLines("a null line", [null]),
  toRawLines("a second bad line", [toLoadLine({ product: ROUND }), { productId: "x", loaded: 1 }]),
  toRawLine("a product id that is no id", { productId: "product" }),
  toRawLines("a line without a product", [{ loaded: 1 }]),
  toRawLines("a line without loaded", [{ productId: toStockProductId(ROUND) }]),
  toRawLine("loaded zero", { loaded: 0 }),
  toRawLine("loaded below zero", { loaded: -1 }),
  toRawLine("loaded that is not whole", { loaded: 1.5 }),
  toRawLine("loaded as text", { loaded: "1" }),
  toRawLine("null loaded", { loaded: null }),
  toLoadCase("a repeated product", toLoadBody([{ product: ROUND }, { product: ROUND, loaded: 2 }])),
  toRawLines("a repeated product in another case", [toLoadLine({ product: ROUND }), { productId: toStockProductId(ROUND).toUpperCase(), loaded: 1 }]),
  toLoadCase("a repeated product with a bad rider id", toLoadBody([{ product: ROUND }, { product: ROUND }], "rider")),
  toLoadCase("a repeated product with an unknown rider", toLoadBody([{ product: ROUND }, { product: ROUND }], UNKNOWN_ID)),
  toRawLines("a repeated unknown product", [
    { productId: UNKNOWN_PRODUCT_ID, loaded: 1 },
    { productId: UNKNOWN_PRODUCT_ID, loaded: 1 },
  ]),
  toLoadCase("an unknown rider", toLoadBody(ONE_ROUND, UNKNOWN_ID)),
  toLoadCase("an inactive rider", toLoadBody(ONE_ROUND), { setup: [toEmployeeInactive(RIDER_ID)] }),
  toLoadCase("a rider without the drive permission", toLoadBody(ONE_ROUND), {
    setup: toOverrideStatements({ employeeId: RIDER_ID, effect: "remove", codes: ["trips.drive"] }),
  }),
  toLoadCase("a cashier as the rider", toLoadBody(ONE_ROUND, CASHIER_ID)),
  toLoadCase("an inactive rider with an open trip", toLoadBody(ONE_ROUND), { setup: [...toOpen("open"), toEmployeeInactive(RIDER_ID)] }),
  toLoadCase("an unknown rider with an unknown product", toLoadBody([{ product: 99 }], UNKNOWN_ID)),
  toLoadCase("a rider with an open trip", toLoadBody(ONE_ROUND), { setup: toOpen("open") }),
  toLoadCase("a rider with a returning trip", toLoadBody(ONE_ROUND), { setup: toOpen("returning") }),
  toLoadCase("a rider whose trip is received", toLoadBody(ONE_ROUND), { setup: toOpen("returned") }),
  toLoadCase("a rider whose trip is reconciled", toLoadBody(ONE_ROUND), { setup: toOpen("reconciled") }),
  toLoadCase("an open trip and an unknown product", toLoadBody([{ product: 99 }]), { setup: toOpen("open") }),
  toLoadCase("an unknown product", toLoadBody([{ product: 99 }])),
  toRawLines("an unknown product in capitals", [{ productId: UNKNOWN_PRODUCT_ID.toUpperCase(), loaded: 1 }]),
  toLoadCase("an inactive product", toLoadBody([{ product: INACTIVE }])),
  toLoadCase("a product without a type", toLoadBody([{ product: ICE }])),
  toLoadCase("a product whose type does not travel", toLoadBody([{ product: SLIM }])),
  toLoadCase("round switched off", toLoadBody([{ product: ALPHA }]), { setup: [ROUND_NOT_DELIVERABLE] }),
  toLoadCase("not deliverable before unknown", toLoadBody([{ product: ICE }, { product: 99 }])),
  toLoadCase("unknown before not deliverable", toLoadBody([{ product: 99 }, { product: ICE }])),
  toLoadCase("not deliverable before a short one", toLoadBody([{ product: ROUND, loaded: 99 }, { product: ICE }])),
  ...toPermissionAccessCases({
    permissions: ["trips.dispatch"],
    call: (name, { actor, setup = [] }) => toLoadCase(name, toLoadBody(ONE_ROUND, SECOND_RIDER_ID), { actor, setup }),
  }),
  toLoadCase("a holder of only trips.dispatch", toLoadBody(ONE_ROUND), { actor: HOLDER_ACTOR, setup: toHolderStatements(["trips.dispatch"]) }),
  toLoadCase("without a permission and a bad body", {}, { actor: { actorId: WASHER_ID, workspace: "owner" }, setup: toHolderStatements(["trips.manage"]) }),
];

const DRAWERS = [toDrawerSessionStatement({ n: 1, cashierId: CASHIER_ID }), toDrawerSessionStatement({ n: 2, cashierId: OWNER_ID })];

const RETURNING_LINES = [
  { product: ROUND, loaded: 5 },
  { product: BOTTLE, loaded: 2 },
  { product: ICE, loaded: 3 },
  { product: SLIM, loaded: 1 },
];

const RETURNING = [...toTripStatements({ n: 1, status: "returning", lines: RETURNING_LINES }), ...DRAWERS];

const toReturnLine = ({ product, full = 0, empty = 0 }: TReturnLine): TJsonObject => ({
  productId: toStockProductId(product),
  returnedFull: full,
  returnedEmpty: empty,
});

const toReturnBody = (lines: readonly TReturnLine[], cashRemitted = 0): TJsonObject => ({ lines: lines.map(toReturnLine), cashRemitted });

const ONE_RETURN = [{ product: ROUND, full: 2, empty: 1 }];

const toReceiveCase = (name: string, body: TJson, { setup = RETURNING, actor = AS_CASHIER, id = toTripId(1) }: TCaseOptions & { id?: TJson } = {}) =>
  toCase(name, { id, body }, { setup, actor });

const toStatusTrip = (status: "open" | "returned" | "reconciled") => [...toTripStatements({ n: 1, status, lines: RETURNING_LINES }), ...DRAWERS];

const toRawReturn = (name: string, lines: TJson) => toReceiveCase(name, { lines, cashRemitted: 0 });

const toRawField = (name: string, changes: TJsonObject) => toRawReturn(name, [{ ...toReturnLine({ product: ROUND }), ...changes }]);

const toCashCase = (name: string, cashRemitted: TJson) => toReceiveCase(name, { lines: [toReturnLine({ product: ROUND })], cashRemitted });

const toCashWith = (name: string, setup: readonly string[], options: { actor?: TActor } = {}) =>
  toReceiveCase(name, toReturnBody(ONE_RETURN, 500), {
    ...options,
    setup: [...toTripStatements({ n: 1, status: "returning", lines: RETURNING_LINES }), ...setup],
  });

const RECEIVE_CASES = [
  toReceiveCase(
    "full and empty ones with cash",
    toReturnBody(
      [
        { product: ROUND, full: 2, empty: 3 },
        { product: BOTTLE, full: 1 },
      ],
      4500
    )
  ),
  toReceiveCase("nothing comes back", toReturnBody([{ product: ROUND }])),
  toReceiveCase("only empty ones", toReturnBody([{ product: ROUND, empty: 4 }])),
  toReceiveCase("more comes back than was loaded", toReturnBody([{ product: ROUND, full: 40, empty: 50 }])),
  toReceiveCase("a product without a type", toReturnBody([{ product: ICE, full: 2, empty: 2 }])),
  toReceiveCase("a product whose type does not travel", toReturnBody([{ product: SLIM, full: 1, empty: 1 }])),
  toReceiveCase("every line in another order", toReturnBody([{ product: SLIM, empty: 1 }, { product: ICE }, { product: BOTTLE, full: 1 }, ...ONE_RETURN])),
  toReceiveCase(
    "a product sent twice",
    toReturnBody([
      { product: ROUND, full: 2, empty: 2 },
      { product: ROUND, full: 1 },
    ])
  ),
  toReceiveCase("a product switched off after the load out", toReturnBody(ONE_RETURN), {
    setup: [...RETURNING, `update public.products set active = false where id = '${toStockProductId(ROUND)}'`],
  }),
  toReceiveCase("the trip id in capitals", toReturnBody(ONE_RETURN), { id: toTripId(1).toUpperCase() }),
  toRawReturn("a product id in capitals", [{ productId: toStockProductId(ROUND).toUpperCase(), returnedFull: 1, returnedEmpty: 0 }]),
  toReceiveCase("expected cash and variance after the receive", toReturnBody(ONE_RETURN, 800), {
    setup: [
      ...RETURNING,
      toTripPaymentStatement({ n: 1, amount: 900 }),
      toDeliveryStatement({ n: 1, customer: 1, at: SETUP_TIME, amount: 100, type: "cash" }),
      toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(ROUND), qty: 2, empties: 1 }),
    ],
  }),
  toReceiveCase("cash above zero by the owner with an own drawer", toReturnBody(ONE_RETURN, 500), { actor: AS_OWNER }),
  toReceiveCase("the most cash", toReturnBody(ONE_RETURN, 2147483647)),
  toCashWith("cash without a drawer", []),
  toCashWith("cash with only the drawer of another", [toDrawerSessionStatement({ n: 2, cashierId: OWNER_ID })]),
  toCashWith("cash with a closed drawer", [toDrawerSessionStatement({ n: 1, cashierId: CASHIER_ID, closedAt: SETUP_TIME, countedCash: 0 })]),
  toReceiveCase("no cash and no drawer", toReturnBody(ONE_RETURN), {
    setup: toTripStatements({ n: 1, status: "returning", lines: RETURNING_LINES }),
  }),
  ...BAD_BODIES.map(([name, body]) => toReceiveCase(name, body)),
  toReceiveCase("no lines", { cashRemitted: 0 }),
  toRawReturn("an empty list of lines", []),
  toRawReturn("lines that are not a list", "lines"),
  toRawReturn("a line that is not an object", [1]),
  toRawReturn("a second bad line", [toReturnLine({ product: ROUND }), { productId: "x", returnedFull: 0, returnedEmpty: 0 }]),
  toRawReturn("a line without a product", [{ returnedFull: 0, returnedEmpty: 0 }]),
  toRawReturn("a line without returnedFull", [{ productId: toStockProductId(ROUND), returnedEmpty: 0 }]),
  toRawReturn("a line without returnedEmpty", [{ productId: toStockProductId(ROUND), returnedFull: 0 }]),
  toRawField("a product id that is no id", { productId: "product" }),
  toRawField("returnedFull below zero", { returnedFull: -1 }),
  toRawField("returnedFull that is not whole", { returnedFull: 1.5 }),
  toRawField("returnedFull as text", { returnedFull: "1" }),
  toRawField("returnedEmpty below zero", { returnedEmpty: -1 }),
  toRawField("returnedEmpty that is not whole", { returnedEmpty: 1.5 }),
  toRawField("null returnedEmpty", { returnedEmpty: null }),
  toCashCase("cash below zero", -1),
  toCashCase("cash that is not whole", 1.5),
  toCashCase("cash as text", "5"),
  toCashCase("null cash", null),
  toReceiveCase("no cash field", { lines: [toReturnLine({ product: ROUND })] }),
  toReceiveCase("bad lines and bad cash", { lines: [], cashRemitted: -1 }),
  toReceiveCase("a bad body on an unknown trip", {}, { id: UNKNOWN_TRIP_ID }),
  toReceiveCase("a bad id and a bad body", {}, { id: "trip" }),
  toReceiveCase("an unknown trip", toReturnBody(ONE_RETURN), { id: UNKNOWN_TRIP_ID }),
  toReceiveCase("null id", toReturnBody(ONE_RETURN), { id: null }),
  toReceiveCase("an open trip", toReturnBody(ONE_RETURN), { setup: toStatusTrip("open") }),
  toReceiveCase("a received trip", toReturnBody(ONE_RETURN), { setup: toStatusTrip("returned") }),
  toReceiveCase("a reconciled trip", toReturnBody(ONE_RETURN), { setup: toStatusTrip("reconciled") }),
  toReceiveCase("the status answers before an unknown product", toReturnBody([{ product: 99 }]), { setup: toStatusTrip("open") }),
  toReceiveCase("a product that is not on the trip", toReturnBody([{ product: ALPHA }])),
  toReceiveCase("an unknown product", toReturnBody([{ product: 99 }])),
  toReceiveCase("the second line is not on the trip", toReturnBody([...ONE_RETURN, { product: ALPHA }])),
  toReceiveCase("a product of another trip", toReturnBody([{ product: ALPHA }]), {
    setup: [...RETURNING, ...toTripStatements({ n: 2, riderId: SECOND_RIDER_ID, lines: [{ product: ALPHA, loaded: 1 }] })],
  }),
  toReceiveCase("an unknown product and cash without a drawer", toReturnBody([{ product: 99 }], 500), {
    setup: toTripStatements({ n: 1, status: "returning", lines: RETURNING_LINES }),
  }),
  ...toPermissionAccessCases({
    permissions: ["trips.dispatch"],
    call: (name, { actor, setup = [] }) => toReceiveCase(name, toReturnBody(ONE_RETURN), { actor, setup: [...RETURNING, ...setup] }),
  }),
  toReceiveCase("a holder of only trips.dispatch", toReturnBody(ONE_RETURN), {
    actor: HOLDER_ACTOR,
    setup: [...RETURNING, ...toHolderStatements(["trips.dispatch"])],
  }),
  toReceiveCase(
    "without a permission and a bad body",
    {},
    {
      actor: { actorId: WASHER_ID, workspace: "owner" },
      setup: toHolderStatements(["trips.manage"]),
    }
  ),
];

const toReconciled = (status: "open" | "returning" | "returned" | "reconciled") => [
  ...toTripStatements({ n: 1, status, cashRemitted: 700, lines: [{ product: ROUND, loaded: 2, returnedFull: 1, returnedEmpty: 1 }] }),
  toTripPaymentStatement({ n: 1, amount: 900 }),
];

const toReconcileCase = (name: string, id: TJson, { setup = toReconciled("returned"), actor = AS_CASHIER }: TCaseOptions = {}) =>
  toCase(name, { id }, { setup, actor });

const RECONCILE_CASES = [
  toReconcileCase("a received trip", toTripId(1)),
  toReconcileCase("the owner reconciles", toTripId(1), { actor: AS_OWNER }),
  toReconcileCase("an id in capitals", toTripId(1).toUpperCase()),
  toReconcileCase("an open trip", toTripId(1), { setup: toReconciled("open") }),
  toReconcileCase("a returning trip", toTripId(1), { setup: toReconciled("returning") }),
  toReconcileCase("a reconciled trip", toTripId(1), { setup: toReconciled("reconciled") }),
  toReconcileCase("an unknown trip", UNKNOWN_TRIP_ID),
  toReconcileCase("null id", null),
  toReconcileCase("an id that is not a uuid", "trip"),
  ...toPermissionAccessCases({
    permissions: ["trips.manage", "trips.dispatch"],
    call: (name, { actor, setup = [] }) => toReconcileCase(name, toTripId(1), { actor, setup: [...toReconciled("returned"), ...setup] }),
  }),
  ...["trips.manage", "trips.dispatch"].map((code) =>
    toReconcileCase(`a holder of only ${code}`, toTripId(1), {
      actor: { actorId: WASHER_ID, workspace: code === "trips.dispatch" ? "cashier" : "owner" },
      setup: [...toReconciled("returned"), ...toHolderStatements([code])],
    })
  ),
  toReconcileCase("without a permission and an unknown trip", UNKNOWN_TRIP_ID, {
    actor: { actorId: WASHER_ID, workspace: "owner" },
    setup: toHolderStatements(["trips.view"]),
  }),
];

const toRaceCall = (fn: string, args: TJsonObject, actor = AS_CASHIER): TRaceCall => ({ fn, args, now: NOW, ...actor });

const toLoadCall = (lines: readonly TLoadLine[], riderId: string = RIDER_ID, actor = AS_CASHIER) =>
  toRaceCall("load_out_trip", { body: toLoadBody(lines, riderId) }, actor);

const DEACTIVATE = toRaceCall("update_employee", { id: RIDER_ID, body: { active: false } }, AS_OWNER);

const ABSENCE = toRaceCall("create_absence", { body: { employeeId: RIDER_ID, from: "2026-06-15", to: "2026-06-16", reason: "Sick", coverage: [] } }, AS_OWNER);

const LOAD_SETUP = [...TRIP_SHELF, ...CLEAR_ABSENCES, SLIM_DELIVERABLE];

const RECEIVE = toRaceCall("receive_trip", { id: toTripId(1), body: toReturnBody([{ product: ROUND, full: 2, empty: 1 }], 500) });
const RECEIVE_AGAIN = toRaceCall("receive_trip", { id: toTripId(1), body: toReturnBody(ONE_RETURN) }, AS_OWNER);
const CLOSE = toRaceCall("close_drawer", { body: { countedCash: 500 } });
const COUNT = toRaceCall("create_counts", { body: { counts: [{ containerType: "round", full: 1, empty: 1 }] } });
const RECONCILE = toRaceCall("reconcile_trip", { id: toTripId(1) });
const RECEIVE_SETUP = [...TRIP_SHELF, ...RETURNING];

export const tripLifecycleCases: TCasesByFunction = {
  load_out_trip: {
    ...rpcContract.load_out_trip,
    cases: LOAD_CASES,
    races: [
      { name: "two load outs for one rider", setup: LOAD_SETUP, first: toLoadCall(ONE_ROUND), second: toLoadCall([{ product: SLIM }]) },
      {
        name: "two riders take the last containers",
        setup: LOAD_SETUP,
        first: toLoadCall([{ product: ROUND, loaded: 5 }]),
        second: toLoadCall([{ product: ROUND, loaded: 5 }], SECOND_RIDER_ID),
      },
      {
        name: "two riders send the types in another order",
        setup: LOAD_SETUP,
        first: toLoadCall([{ product: ROUND }, { product: SLIM }]),
        second: toLoadCall([{ product: SLIM }, { product: ROUND }], SECOND_RIDER_ID),
      },
      { name: "the rider is made inactive first", setup: LOAD_SETUP, first: DEACTIVATE, second: toLoadCall(ONE_ROUND) },
      { name: "a load out before the rider is made inactive", setup: LOAD_SETUP, first: toLoadCall(ONE_ROUND), second: DEACTIVATE },
      { name: "the rider is made absent first", setup: LOAD_SETUP, first: ABSENCE, second: toLoadCall(ONE_ROUND) },
      { name: "a load out before the rider is made absent", setup: LOAD_SETUP, first: toLoadCall(ONE_ROUND), second: ABSENCE },
    ],
  },
  receive_trip: {
    ...rpcContract.receive_trip,
    cases: RECEIVE_CASES,
    races: [
      { name: "one trip received twice", setup: RECEIVE_SETUP, first: RECEIVE, second: RECEIVE_AGAIN },
      { name: "a drawer closes before a receive", setup: RECEIVE_SETUP, first: CLOSE, second: RECEIVE },
      { name: "a receive before the drawer closes", setup: RECEIVE_SETUP, first: RECEIVE, second: CLOSE },
      { name: "a receive before a count", setup: RECEIVE_SETUP, first: RECEIVE, second: COUNT },
      { name: "a count before a receive", setup: RECEIVE_SETUP, first: COUNT, second: RECEIVE },
    ],
  },
  reconcile_trip: {
    ...rpcContract.reconcile_trip,
    cases: RECONCILE_CASES,
    races: [
      { name: "one trip reconciled twice", setup: [...TRIP_SHELF, ...toReconciled("returned")], first: RECONCILE, second: RECONCILE },
      { name: "a receive before a reconcile", setup: RECEIVE_SETUP, first: RECEIVE, second: RECONCILE },
      { name: "a reconcile before a receive", setup: RECEIVE_SETUP, first: RECONCILE, second: RECEIVE },
    ],
  },
};
