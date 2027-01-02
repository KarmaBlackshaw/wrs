import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toDeliveryId } from "./support/toDeliveryId.ts";
import { toDeliveryLineStatement } from "./support/toDeliveryLineStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toDepositEntryStatement } from "./support/toDepositEntryStatement.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";
import { toShortageStatement } from "./support/toShortageStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toTripId } from "./support/toTripId.ts";
import { toTripPaymentStatement } from "./support/toTripPaymentStatement.ts";
import { toTripStatements } from "./support/toTripStatements.ts";
import { TRIP_SHELF } from "./support/tripShelf.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor; now?: string };

const NOW = "2026-06-15T04:00:00.000Z";
const AS_RIDER = { actorId: RIDER_ID, workspace: "rider" };
const AS_HOLDER = { actorId: WASHER_ID, workspace: "owner" };
const UNKNOWN_TRIP_ID = toTripId(999);
const READ_PERMISSIONS = ["trips.view", "trips.dispatch", "trips.drive"];

const FULL_TRIP = [
  toDrawerSessionStatement({ n: 1, cashierId: CASHIER_ID }),
  ...toTripStatements({
    n: 1,
    status: "reconciled",
    loadedAt: "2026-06-10T00:00:00.000Z",
    endedAt: "2026-06-10T08:00:00.000Z",
    returnedAt: "2026-06-10T09:00:00.000Z",
    receivedBy: CASHIER_ID,
    sessionId: toDrawerSessionId(1),
    cashRemitted: 5000,
    reconciledBy: OWNER_ID,
    reconciledAt: "2026-06-10T10:00:00.000Z",
    lines: [
      { product: 1, loaded: 10, returnedFull: 3, returnedEmpty: 4 },
      { product: 4, loaded: 2, returnedFull: 2, returnedEmpty: 0 },
      { product: 2, loaded: 1 },
      { product: 3, loaded: 5, returnedFull: 5, returnedEmpty: 0 },
      { product: 6, loaded: 1, returnedFull: 1, returnedEmpty: 1 },
    ],
  }),
  toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-10T01:00:00.000Z", amount: 12000, type: "cash" }),
  toDeliveryStatement({ n: 2, customer: 2, at: "2026-06-10T02:00:00.000Z", amount: 3000, type: "credit" }),
  toDeliveryStatement({ n: 3, customer: 2, at: "2026-06-10T03:00:00.000Z", amount: 7000, type: "cash", isVoided: true }),
  toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(1), qty: 4, empties: 2 }),
  toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(4), qty: 3, empties: 1 }),
  toDeliveryLineStatement({ delivery: 2, productId: toStockProductId(1), qty: 2, empties: 1 }),
  toDeliveryLineStatement({ delivery: 3, productId: toStockProductId(1), qty: 99, empties: 99 }),
];

const CASH_PARTS = [
  toDrawerSessionStatement({ n: 2, cashierId: OWNER_ID }),
  ...toTripStatements({ n: 2, riderId: SECOND_RIDER_ID }),
  toDeliveryStatement({ n: 4, customer: 1, at: "2026-06-10T04:00:00.000Z", amount: 500, type: "e_wallet" }),
  toDepositEntryStatement({ n: 1, amount: 100, method: "cash", tripId: toTripId(1), refType: "delivery", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 2, amount: 200, method: "e_wallet", tripId: toTripId(1), refType: "delivery", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 3, amount: 400, method: "cash", tripId: toTripId(1), refType: "other", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 4, amount: 30, method: "cash", tripId: toTripId(1), kind: "refunded" }),
  toDepositEntryStatement({ n: 5, amount: 40, method: "cash", tripId: toTripId(1), kind: "refunded", drawerSessionId: toDrawerSessionId(2) }),
  toDepositEntryStatement({ n: 6, amount: 50, method: "e_wallet", tripId: toTripId(1), kind: "refunded" }),
  toDepositEntryStatement({ n: 7, amount: 60, tripId: toTripId(1), kind: "forfeited" }),
  toDepositEntryStatement({ n: 8, amount: 70, tripId: toTripId(1), kind: "waived", refType: "delivery", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 9, amount: 80, method: "cash", tripId: toTripId(2) }),
  toTripPaymentStatement({ n: 1, amount: 900 }),
  toTripPaymentStatement({ n: 2, amount: 901, method: "e_wallet" }),
  toTripPaymentStatement({ n: 3, amount: 902, isVoided: true }),
  toTripPaymentStatement({ n: 4, amount: 903, trip: 2 }),
];

const DETAIL = [...FULL_TRIP, ...CASH_PARTS];

const toGetCase = (name: string, id: TJson, { setup = DETAIL, actor = AS_OWNER, now = NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: { id },
  setup: [...TRIP_SHELF, ...setup],
  now,
  ...actor,
});

const ONE_LINE = toTripStatements({ n: 1, lines: [{ product: 1, loaded: 2 }] });

const toPriceStatement = (amount: number, from: string) =>
  `insert into public.prices (product_id, amount, effective_from) values ('${toStockProductId(1)}', ${amount}, '${from}')`;

const toTierStatement = (n: number, minQty: number, amount: number, type: "retail" | null = null) =>
  `insert into public.price_tiers (id, product_id, customer_type, min_qty, amount, effective_from)
    values ('00000000-0000-4000-a601-${String(n).padStart(12, "0")}', '${toStockProductId(1)}', ${type === null ? "null" : `'${type}'`}, ${minQty}, ${amount}, '${SETUP_TIME}')`;

const CLEAR_ROUND_PRICE = `delete from public.prices where product_id = '${toStockProductId(1)}'`;

const OWN_TRIP_OF_HOLDER = toTripStatements({ n: 3, riderId: WASHER_ID, lines: [{ product: 1, loaded: 1 }] });

const GET_CASES = [
  toGetCase("every part of a reconciled trip", toTripId(1)),
  toGetCase("a trip without lines or deliveries", toTripId(2), { setup: CASH_PARTS }),
  toGetCase("an id in capitals", toTripId(1).toUpperCase()),
  toGetCase("an unknown trip", UNKNOWN_TRIP_ID),
  toGetCase("null id", null),
  toGetCase("an id that is not a uuid", "nope"),
  toGetCase("a rider sees the own trip", toTripId(1), { actor: AS_RIDER }),
  toGetCase("a rider asks for the trip of another", toTripId(2), { actor: AS_RIDER }),
  toGetCase("a rider asks for an unknown trip", UNKNOWN_TRIP_ID, { actor: AS_RIDER }),
  toGetCase("a rider asks for null", null, { actor: AS_RIDER }),
  toGetCase("a rider with the view permission sees another trip", toTripId(2), {
    actor: AS_RIDER,
    setup: [...DETAIL, ...toOverrideStatements({ employeeId: RIDER_ID, effect: "grant", codes: ["trips.view"] })],
  }),
  toGetCase("a rider with the dispatch permission sees another trip", toTripId(2), {
    actor: AS_RIDER,
    setup: [...DETAIL, ...toOverrideStatements({ employeeId: RIDER_ID, effect: "grant", codes: ["trips.dispatch"] })],
  }),
  toGetCase("only the drive permission sees the own trip", toTripId(3), {
    actor: { actorId: WASHER_ID, workspace: "rider" },
    setup: [...OWN_TRIP_OF_HOLDER, ...toHolderStatements(["trips.drive"])],
  }),
  toGetCase("only the drive permission and the trip of another", toTripId(1), {
    actor: { actorId: WASHER_ID, workspace: "rider" },
    setup: [...DETAIL, ...toHolderStatements(["trips.drive"])],
  }),
  toGetCase("a price that starts exactly now", toTripId(1), { setup: [...ONE_LINE, toPriceStatement(3100, NOW)] }),
  toGetCase("a price that starts one millisecond later", toTripId(1), { setup: [...ONE_LINE, toPriceStatement(3100, "2026-06-15T04:00:00.001Z")] }),
  toGetCase("a product without a price", toTripId(1), { setup: [...ONE_LINE, CLEAR_ROUND_PRICE] }),
  toGetCase("a tier from two pieces is not used", toTripId(1), { setup: [...ONE_LINE, toTierStatement(1, 2, 2200)] }),
  toGetCase("a tier of a customer type is not used", toTripId(1), { setup: [...ONE_LINE, toTierStatement(1, 1, 2200, "retail")] }),
  toGetCase("a customer price is never used", toTripId(1), {
    setup: [
      ...ONE_LINE,
      `insert into public.customer_prices (customer_id, product_id, amount, effective_from)
        values ('00000000-0000-4000-a710-000000000001', '${toStockProductId(1)}', 5, '${SETUP_TIME}')`,
    ],
  }),
  toGetCase("delivered more than loaded", toTripId(1), {
    setup: [
      ...ONE_LINE,
      toDeliveryStatement({ n: 1, customer: 1, at: SETUP_TIME }),
      toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(1), qty: 7, empties: 9 }),
    ],
  }),
  toGetCase("more returned than loaded", toTripId(1), {
    setup: toTripStatements({ n: 1, status: "returned", cashRemitted: 0, lines: [{ product: 1, loaded: 2, returnedFull: 5, returnedEmpty: 3 }] }),
  }),
  toGetCase("a delivered product that is not on the trip", toTripId(1), {
    setup: [
      ...ONE_LINE,
      toDeliveryStatement({ n: 1, customer: 1, at: SETUP_TIME }),
      toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(4), qty: 7 }),
    ],
  }),
  toGetCase("lines by name and then id", toTripId(1), {
    setup: toTripStatements({
      n: 1,
      lines: [7, 2, 4, 6, 3, 1, 5].map((product) => ({ product, loaded: product })),
    }),
  }),
  toGetCase("deliveries of one instant by id", toTripId(1), {
    setup: [...ONE_LINE, ...[3, 1, 4, 2].map((n) => toDeliveryStatement({ n, customer: 1, at: SETUP_TIME, amount: n }))],
  }),
  toGetCase("a pending shortage", toTripId(1), { setup: [...ONE_LINE, toShortageStatement({ n: 1, trip: 1 })] }),
  toGetCase("only a dismissed shortage", toTripId(1), { setup: [...ONE_LINE, toShortageStatement({ n: 1, trip: 1, isDismissed: true })] }),
  toGetCase("a dismissed and an open shortage", toTripId(1), {
    setup: [...ONE_LINE, toShortageStatement({ n: 1, trip: 1, isDismissed: true }), toShortageStatement({ n: 2, trip: 1 })],
  }),
  toGetCase("a drawer shortage with the same reference", toTripId(1), { setup: [...ONE_LINE, toShortageStatement({ n: 1, trip: 1, source: "drawer" })] }),
  toGetCase("a shortage of another trip", toTripId(1), { setup: [...ONE_LINE, toShortageStatement({ n: 1, trip: 2 })] }),
  toGetCase("expected cash and variance that fall short", toTripId(1), {
    setup: [...toTripStatements({ n: 1, status: "returned", cashRemitted: 1 }), toTripPaymentStatement({ n: 1, amount: 900 })],
  }),
  toGetCase("a negative expected cash", toTripId(1), {
    setup: [...toTripStatements({ n: 1 }), toDepositEntryStatement({ n: 1, amount: 300, method: "cash", tripId: toTripId(1), kind: "refunded" })],
  }),
  toGetCase("sums above the integer limit", toTripId(1), {
    setup: [
      ...toTripStatements({ n: 1, status: "returned", cashRemitted: 0 }),
      toTripPaymentStatement({ n: 1, amount: 2_000_000_000 }),
      toTripPaymentStatement({ n: 2, amount: 2_000_000_000 }),
      toDeliveryStatement({ n: 1, customer: 1, at: SETUP_TIME, amount: 2_000_000_000, type: "cash" }),
      toDepositEntryStatement({ n: 1, amount: 2_000_000_000, method: "cash", tripId: toTripId(1), refType: "delivery", refId: toDeliveryId(1) }),
      toDepositEntryStatement({ n: 2, amount: 2_000_000_000, method: "cash", tripId: toTripId(1), refType: "delivery", refId: toDeliveryId(1) }),
    ],
  }),
  ...toPermissionAccessCases({
    permissions: READ_PERMISSIONS,
    call: (name, { actor, setup = [] }) => toGetCase(name, toTripId(1), { actor, setup: [...DETAIL, ...setup] }),
  }),
  ...READ_PERMISSIONS.map((code) =>
    toGetCase(`a holder of only ${code}`, toTripId(1), {
      actor: { actorId: WASHER_ID, workspace: code === "trips.dispatch" ? "cashier" : code === "trips.drive" ? "rider" : "owner" },
      setup: [...DETAIL, ...toHolderStatements([code])],
    })
  ),
  toGetCase("without a permission and an unknown trip", UNKNOWN_TRIP_ID, { actor: AS_HOLDER, setup: toHolderStatements(["sales.view"]) }),
];

const LISTED = [
  ...toTripStatements({ n: 1, loadedAt: "2026-06-09T15:59:59.999Z" }),
  ...toTripStatements({ n: 2, status: "returning", loadedAt: "2026-06-09T16:00:00.000Z", riderId: SECOND_RIDER_ID }),
  ...toTripStatements({ n: 3, status: "returned", loadedAt: "2026-06-11T15:59:59.999Z", cashRemitted: 100, returnedAt: NOW, receivedBy: CASHIER_ID }),
  ...toTripStatements({ n: 4, status: "reconciled", loadedAt: "2026-06-11T16:00:00.000Z", riderId: MULTI_ID, cashRemitted: 0, reconciledBy: OWNER_ID }),
  ...toTripStatements({ n: 5, loadedAt: "2026-06-01T00:00:00.000Z", riderId: WASHER_ID }),
  toTripPaymentStatement({ n: 1, trip: 3, amount: 700 }),
];

const TIED = [2, 4, 1, 3].flatMap((n) => toTripStatements({ n, loadedAt: "2026-06-05T00:00:00.000Z" }));

const TWENTY_SEVEN = Array.from({ length: 27 }, (_, index) =>
  toTripStatements({ n: index + 1, loadedAt: `2026-05-${String(index + 1).padStart(2, "0")}T00:00:00.000Z` })
).flat();

const toListCase = (name: string, query: TJson, { setup = LISTED, actor = AS_OWNER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: { query },
  setup: [...TRIP_SHELF, ...setup],
  now: NOW,
  ...actor,
});

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...TRIP_SHELF, ...LISTED], now: NOW })),
  toListCase("every trip, newest first", {}),
  toListCase("no trips", {}, { setup: [] }),
  toListCase("q does not filter", { q: "nothing matches this" }),
  ...["open", "returning", "returned", "reconciled"].map((status) => toListCase(`the status ${status}`, { status })),
  toListCase("one rider", { riderId: SECOND_RIDER_ID }),
  toListCase("one rider in capitals", { riderId: MULTI_ID.toUpperCase() }),
  toListCase("an unknown rider", { riderId: UNKNOWN_ID }),
  toListCase("from the first instant to the last one of two days", { from: "2026-06-10", to: "2026-06-11" }),
  toListCase("only from", { from: "2026-06-10" }),
  toListCase("only to", { to: "2026-06-11" }),
  toListCase("one day", { from: "2026-06-10", to: "2026-06-10" }),
  toListCase("from after to", { from: "2026-06-11", to: "2026-06-10" }),
  toListCase("every filter at once", { from: "2026-06-10", to: "2026-06-11", status: "returned", riderId: RIDER_ID }),
  toListCase("trips of one instant", {}, { setup: TIED }),
  toListCase("the first page of trips of one instant", { pageSize: 3 }, { setup: TIED }),
  toListCase("the second page of trips of one instant", { page: 2, pageSize: 3 }, { setup: TIED }),
  toListCase("more trips than a page", {}, { setup: TWENTY_SEVEN }),
  toListCase("the second page", { page: 2 }, { setup: TWENTY_SEVEN }),
  toListCase("empty filters", { from: "", to: "", status: "", riderId: "" }),
  toListCase("null filters", { from: null, to: null, status: null, riderId: null }),
  toListCase("a rider sees only own trips", {}, { actor: AS_RIDER }),
  toListCase("a rider who sends another rider gets own trips", { riderId: SECOND_RIDER_ID }, { actor: AS_RIDER }),
  toListCase("a rider who sends a rider id that is no id", { riderId: "rider" }, { actor: AS_RIDER }),
  toListCase(
    "a rider with the view permission sees every trip",
    { riderId: SECOND_RIDER_ID },
    {
      actor: AS_RIDER,
      setup: [...LISTED, ...toOverrideStatements({ employeeId: RIDER_ID, effect: "grant", codes: ["trips.view"] })],
    }
  ),
  toListCase("a cashier sees every trip", {}, { actor: AS_CASHIER }),
  toListCase("a from that is no day", { from: "2026-02-30" }),
  toListCase("a from with a time", { from: "2026-06-01T00:00:00Z" }),
  toListCase("a number as from", { from: 20260601 }),
  toListCase("a to that is no day", { to: "June" }),
  toListCase("an unknown status", { status: "closed" }),
  toListCase("a status in capitals", { status: "OPEN" }),
  toListCase("a rider id that is no id", { riderId: "rider" }),
  toListCase("a number as rider id", { riderId: 3 }),
  toListCase("a bad page and pageSize", { page: 0, pageSize: 0 }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and from", { q: "a".repeat(101), from: "June" }),
  toListCase("a bad from and to", { from: "June", to: "July" }),
  toListCase("a bad to and status", { to: "June", status: "closed" }),
  toListCase("a bad status and rider", { status: "closed", riderId: "rider" }),
  ...toPermissionAccessCases({
    permissions: READ_PERMISSIONS,
    call: (name, { actor, setup = [] }) => toListCase(name, {}, { actor, setup: [...LISTED, ...setup] }),
  }),
  ...READ_PERMISSIONS.map((code) =>
    toListCase(
      `a holder of only ${code}`,
      {},
      {
        actor: { actorId: WASHER_ID, workspace: code === "trips.dispatch" ? "cashier" : code === "trips.drive" ? "rider" : "owner" },
        setup: [...LISTED, ...toHolderStatements([code])],
      }
    )
  ),
  toListCase("without a permission and a bad query", { page: 0 }, { actor: AS_HOLDER, setup: toHolderStatements(["sales.view"]) }),
];

export const tripCases: TCasesByFunction = {
  list_trips: { ...rpcContract.list_trips, cases: LIST_CASES, races: [] },
  get_trip: { ...rpcContract.get_trip, cases: GET_CASES, races: [] },
};
