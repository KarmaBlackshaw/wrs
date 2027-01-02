import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OTHER_CASHIER } from "./support/asOtherCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { COUNTER_NOW } from "./support/counterNow.ts";
import { CREDIT_SALE_BODY } from "./support/creditSaleBody.ts";
import { CREDIT_SALE_SHELF } from "./support/creditSaleShelf.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID } from "./support/employeeIds.ts";
import { MONEY_SHELF } from "./support/moneyShelf.ts";
import { OWED_AT_LIMIT } from "./support/owedAtLimit.ts";
import { OWED_SHELF } from "./support/owedShelf.ts";
import { toAdjustmentBody } from "./support/toAdjustmentBody.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toMoneyCall } from "./support/toMoneyCall.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toPaymentBody } from "./support/toPaymentBody.ts";
import { toPaymentId } from "./support/toPaymentId.ts";
import { toPaymentStatement } from "./support/toPaymentStatement.ts";
import { toPaymentWriteCases } from "./support/toPaymentWriteCases.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toTripId } from "./support/toTripId.ts";
import { toTripStatements } from "./support/toTripStatements.ts";
import { TRIP_SHELF } from "./support/tripShelf.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor };

const AS_RIDER = { actorId: RIDER_ID, workspace: "rider" };
const COLLECTING_RIDER = toOverrideStatements({ employeeId: RIDER_ID, effect: "grant", codes: ["receivables.collect"] });
const CLOSED_DRAWERS = `update public.drawer_sessions set closed_at = '${COUNTER_NOW}'`;
const CLOSED_OWN_DRAWER = `${CLOSED_DRAWERS} where id = '${toDrawerSessionId(1)}'`;
const UNKNOWN_CUSTOMER = toCustomerId(999);
const UNKNOWN_TRIP_ID = toTripId(999);

const toCreateCase = (name: string, body: TJson, { setup = OWED_SHELF, actor = AS_CASHIER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: { body },
  setup: [...MONEY_SHELF, ...setup],
  now: COUNTER_NOW,
  ...actor,
});

const toTrip = (status: "open" | "returning" | "returned" | "reconciled", riderId = RIDER_ID) => [
  ...OWED_SHELF,
  ...COLLECTING_RIDER,
  ...toTripStatements({ n: 1, status, riderId }),
];

const toTripCase = (name: string, changes: Record<string, TJson> = {}, { setup = toTrip("open"), actor = AS_RIDER }: TCaseOptions = {}) =>
  toCreateCase(name, toPaymentBody({ tripId: toTripId(1), ...changes }), { setup, actor });

const TRIP_CASES = [
  toTripCase("a cash payment on the own trip"),
  toTripCase("an e-wallet payment of the whole balance on the own trip", { amount: 1000, method: "e_wallet" }),
  toTripCase("a trip id in capitals", { tripId: toTripId(1).toUpperCase() }),
  toTripCase("an unknown trip", { tripId: UNKNOWN_TRIP_ID }),
  toTripCase("a trip of another rider", {}, { setup: toTrip("open", SECOND_RIDER_ID) }),
  toTripCase("a trip of another rider that is not open", {}, { setup: toTrip("returned", SECOND_RIDER_ID) }),
  toTripCase("a cashier names the trip of a rider", {}, { actor: AS_CASHIER }),
  toTripCase("the owner as the rider of the own trip", {}, { setup: toTrip("open", OWNER_ID), actor: AS_OWNER }),
  toTripCase("a trip that is returning", {}, { setup: toTrip("returning") }),
  toTripCase("a trip that is returned", {}, { setup: toTrip("returned") }),
  toTripCase("a trip that is reconciled", {}, { setup: toTrip("reconciled") }),
  toTripCase("a trip that is not open with the id in capitals", { tripId: toTripId(1).toUpperCase() }, { setup: toTrip("returned") }),
  toTripCase("more than the customer owes on a trip", { amount: 1001 }),
  toTripCase("an unknown customer on a trip", { customerId: UNKNOWN_CUSTOMER }),
  toTripCase("an unknown trip and an unknown customer", { tripId: UNKNOWN_TRIP_ID, customerId: UNKNOWN_CUSTOMER }),
  toTripCase("a trip that is not open and an unknown customer", { customerId: UNKNOWN_CUSTOMER }, { setup: toTrip("returned") }),
  toTripCase("a trip that is not open and too much", { amount: 1001 }, { setup: toTrip("returned") }),
  toTripCase("a null trip id", { tripId: null }),
  toTripCase("a number as the trip id", { tripId: 5 }),
  toTripCase("a trip id that is no uuid", { tripId: "trip" }),
  toTripCase("a bad method and a bad trip id", { method: "card", tripId: "trip" }),
  toCreateCase("a rider without a trip has no drawer", toPaymentBody(), { setup: [...OWED_SHELF, ...COLLECTING_RIDER], actor: AS_RIDER }),
];

const DRAWER_CASES = [
  toCreateCase("the owner takes it from the cashier workspace", toPaymentBody(), { actor: AS_OTHER_CASHIER }),
  toCreateCase("no open drawer", toPaymentBody(), { setup: [...OWED_SHELF, CLOSED_DRAWERS] }),
  toCreateCase("only the drawer of someone else is open", toPaymentBody(), { setup: [...OWED_SHELF, CLOSED_OWN_DRAWER] }),
  toCreateCase("no open drawer and an unknown customer", toPaymentBody({ customerId: UNKNOWN_CUSTOMER }), { setup: [CLOSED_DRAWERS] }),
  toCreateCase("no open drawer and too much", toPaymentBody({ amount: 1001 }), { setup: [...OWED_SHELF, CLOSED_DRAWERS] }),
  toCreateCase("a bad body and no open drawer", toPaymentBody({ amount: 0 }), { setup: [...OWED_SHELF, CLOSED_DRAWERS] }),
];

const EVERY_DRAWER = [toDrawerSessionStatement({ n: 3, cashierId: RIDER_ID }), toDrawerSessionStatement({ n: 4, cashierId: MULTI_ID })];

const CREATE_CASES = [
  ...toPaymentWriteCases({ toCase: (name, body, setup) => toCreateCase(name, body, { setup }) }),
  ...DRAWER_CASES,
  ...TRIP_CASES,
  ...toPermissionAccessCases({
    permissions: ["receivables.collect"],
    call: (name, { actor, setup = [] }) => toCreateCase(name, toPaymentBody(), { actor, setup: [...OWED_SHELF, ...EVERY_DRAWER, ...setup] }),
  }),
];

const toTripPaymentCall = (changes: Record<string, TJson> = {}) =>
  toMoneyCall({ fn: "create_payment", body: toPaymentBody({ tripId: toTripId(1), ...changes }), actor: AS_RIDER });

const toCreateCall = (changes: Record<string, TJson> = {}, actor: TActor = AS_CASHIER) =>
  toMoneyCall({ fn: "create_payment", body: toPaymentBody(changes), actor });

const ADJUST_ALL = toMoneyCall({ fn: "create_credit_adjustment", body: toAdjustmentBody({ amount: -1000 }), actor: AS_OWNER });
const SALE = toMoneyCall({ fn: "create_walk_in_sale", body: CREDIT_SALE_BODY, actor: AS_OTHER_CASHIER });
const CLOSE = toMoneyCall({ fn: "close_drawer", body: { countedCash: 400 }, actor: AS_CASHIER });

const RECEIVE: TRaceCall = {
  fn: "receive_trip",
  args: { id: toTripId(1), body: { lines: [{ productId: toStockProductId(1), returnedFull: 2, returnedEmpty: 0 }], cashRemitted: 0 } },
  now: COUNTER_NOW,
  ...AS_CASHIER,
};

const OWED_COUNTER = [...MONEY_SHELF, ...OWED_SHELF];
const NOTHING_OWED = [...MONEY_SHELF, ...CREDIT_SALE_SHELF];

const toTripRaceSetup = (status: "open" | "returning") => [
  ...TRIP_SHELF,
  ...COLLECTING_RIDER,
  ...toTripStatements({ n: 1, status, lines: [{ product: 1, loaded: 2 }] }),
  ...OWED_SHELF,
];

const CREATE_RACES = [
  {
    name: "two cashiers take the same balance",
    setup: OWED_COUNTER,
    first: toCreateCall({ amount: 600 }),
    second: toCreateCall({ amount: 600 }, AS_OTHER_CASHIER),
  },
  { name: "one cashier sends the same payment twice", setup: OWED_COUNTER, first: toCreateCall({ amount: 600 }), second: toCreateCall({ amount: 600 }) },
  { name: "a payment before an adjustment of the same balance", setup: OWED_COUNTER, first: toCreateCall({ amount: 1000 }), second: ADJUST_ALL },
  { name: "an adjustment before a payment of the same balance", setup: OWED_COUNTER, first: ADJUST_ALL, second: toCreateCall({ amount: 1000 }) },
  { name: "a credit sale before a payment", setup: NOTHING_OWED, first: SALE, second: toCreateCall({ amount: 500 }) },
  { name: "a payment before a credit sale at the limit", setup: [...NOTHING_OWED, OWED_AT_LIMIT], first: toCreateCall({ amount: 500 }), second: SALE },
  { name: "a payment before its drawer closes", setup: OWED_COUNTER, first: toCreateCall(), second: CLOSE },
  { name: "a drawer closes before a payment", setup: OWED_COUNTER, first: CLOSE, second: toCreateCall() },
  {
    name: "two payments with one id for two customers",
    setup: OWED_COUNTER,
    first: toCreateCall({ id: toPaymentId(50) }),
    second: toCreateCall({ id: toPaymentId(50), customerId: toCustomerId(2) }, AS_OTHER_CASHIER),
  },
  { name: "two payments on one trip", setup: toTripRaceSetup("open"), first: toTripPaymentCall({ amount: 600 }), second: toTripPaymentCall({ amount: 600 }) },
  { name: "a receive before a payment on the trip", setup: toTripRaceSetup("returning"), first: RECEIVE, second: toTripPaymentCall() },
  { name: "a payment on an open trip before a receive", setup: toTripRaceSetup("open"), first: toTripPaymentCall(), second: RECEIVE },
];

const toListed = (n: number, changes: Partial<Parameters<typeof toPaymentStatement>[0]> = {}) =>
  toPaymentStatement({ n, at: `2026-06-${String(n).padStart(2, "0")}T02:00:00.000Z`, amount: n * 100, ...changes });

const NAMES_WITH_SPACES = [
  `update public.customers set first_name = '  ana  maria ', last_name = ' de la  Cruz ' where id = '${toCustomerId(1)}'`,
  `update public.employees set first_name = '  Cass ', last_name = ' Till  ' where id = '${CASHIER_ID}'`,
];

const LISTED = [
  ...NAMES_WITH_SPACES,
  toListed(1, { source: "drawer", collectedBy: CASHIER_ID, drawerSessionId: toDrawerSessionId(1) }),
  toListed(2, { customer: 2, source: "trip", method: "e_wallet", collectedBy: RIDER_ID, tripId: toTripId(1) }),
  toListed(3),
  toListed(4, { isVoided: true }),
  toListed(5, { customer: 2, at: "2026-06-03T02:00:00.000Z" }),
];

const TIED = [2, 4, 1, 3].map((n) => toListed(n, { at: "2026-06-05T00:00:00.000Z" }));

const TWENTY_SEVEN = Array.from({ length: 27 }, (_, index) => toListed(index + 1, { customer: index % 3 === 0 ? 2 : 1 }));

const toListCase = (name: string, query: TJson, { setup = LISTED, actor = AS_OWNER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: { query },
  setup: [...MONEY_SHELF, ...setup],
  now: COUNTER_NOW,
  ...actor,
});

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...MONEY_SHELF, ...LISTED], now: COUNTER_NOW })),
  toListCase("every source and method, newest first, a voided one too", {}),
  toListCase("no payments", {}, { setup: [] }),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toListCase("one customer", { customerId: toCustomerId(2) }),
  toListCase("one customer in capitals", { customerId: toCustomerId(1).toUpperCase() }),
  toListCase("an unknown customer", { customerId: UNKNOWN_ID }),
  toListCase("an empty customer id", { customerId: "" }),
  toListCase("a null customer id", { customerId: null }),
  toListCase("a customer id that is no uuid", { customerId: "customer" }),
  toListCase("a number as the customer id", { customerId: 5 }),
  toListCase("an object as the customer id", { customerId: { id: 1 } }),
  toListCase("payments of one instant", {}, { setup: TIED }),
  toListCase("the first page of payments of one instant", { pageSize: 3 }, { setup: TIED }),
  toListCase("the second page of payments of one instant", { page: 2, pageSize: 3 }, { setup: TIED }),
  toListCase("more payments than a page", {}, { setup: TWENTY_SEVEN }),
  toListCase("the second page", { page: 2 }, { setup: TWENTY_SEVEN }),
  toListCase("the second page of one customer", { page: 2, pageSize: 4, customerId: toCustomerId(2) }, { setup: TWENTY_SEVEN }),
  toListCase("a bad page and pageSize", { page: 0, pageSize: 0 }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and customer id", { q: "a".repeat(101), customerId: "customer" }),
  ...toPermissionAccessCases({
    permissions: ["receivables.view"],
    call: (name, { actor, setup = [] }) => toListCase(name, {}, { actor, setup: [...LISTED, ...setup] }),
  }),
];

export const paymentCases: TCasesByFunction = {
  create_payment: { ...rpcContract.create_payment, cases: CREATE_CASES, races: CREATE_RACES },
  list_payments: { ...rpcContract.list_payments, cases: LIST_CASES, races: [] },
};
