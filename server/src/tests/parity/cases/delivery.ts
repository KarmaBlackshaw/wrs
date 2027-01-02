import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toDeliveryId } from "./support/toDeliveryId.ts";
import { toDeliveryLineStatement } from "./support/toDeliveryLineStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toDepositEntryStatement } from "./support/toDepositEntryStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toTripId } from "./support/toTripId.ts";
import { toTripStatements } from "./support/toTripStatements.ts";
import { TRIP_SHELF } from "./support/tripShelf.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor };

const NOW = "2026-06-15T04:00:00.000Z";
const AS_RIDER = { actorId: RIDER_ID, workspace: "rider" };
const AS_HOLDER = { actorId: WASHER_ID, workspace: "owner" };
const READ_PERMISSIONS = ["trips.view", "trips.dispatch", "trips.drive"];
const UNKNOWN_CUSTOMER_ID = "00000000-0000-4000-a710-0000000000ff";

const TRIPS = [...toTripStatements({ n: 1 }), ...toTripStatements({ n: 2, riderId: SECOND_RIDER_ID })];

const LISTED = [
  ...TRIPS,
  toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-01T00:00:00.000Z", amount: 1, type: "cash" }),
  toDeliveryStatement({ n: 2, customer: 2, at: "2026-06-02T00:00:00.000Z", amount: 2, type: "e_wallet" }),
  toDeliveryStatement({ n: 3, customer: 1, trip: 2, at: "2026-06-03T00:00:00.000Z", amount: 4 }),
  toDeliveryStatement({ n: 4, customer: 2, trip: 2, at: "2026-06-04T00:00:00.000Z", amount: 8, isVoided: true }),
  toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(1), qty: 2, empties: 1, unitPrice: 3000 }),
  ...[7, 2, 4, 6, 3, 1, 5].map((product) =>
    toDeliveryLineStatement({ delivery: 2, productId: toStockProductId(product), qty: product, unitPrice: product * 10 })
  ),
  toDeliveryLineStatement({ delivery: 3, productId: toStockProductId(3), qty: 1 }),
];

const DEPOSITS = [
  ...LISTED,
  toDepositEntryStatement({ n: 1, amount: 100, method: "cash", refType: "delivery", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 2, amount: 200, method: "e_wallet", refType: "delivery", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 3, amount: 400, refType: "delivery", refId: toDeliveryId(1), containerType: "slim" }),
  toDepositEntryStatement({ n: 4, amount: 800, kind: "refunded", method: "cash", refType: "delivery", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 5, amount: 1600, method: "cash", refType: "walk_in_sale", refId: toDeliveryId(1) }),
  toDepositEntryStatement({ n: 6, amount: 3200, method: "cash", refType: "delivery", refId: toDeliveryId(2), customer: 2, kind: "waived" }),
  toDepositEntryStatement({ n: 7, amount: 2_000_000_000, method: "cash", refType: "delivery", refId: toDeliveryId(3) }),
  toDepositEntryStatement({ n: 8, amount: 2_000_000_000, method: "cash", refType: "delivery", refId: toDeliveryId(3) }),
];

const TIED = [...TRIPS, ...[3, 1, 4, 2].map((n) => toDeliveryStatement({ n, customer: 1, at: SETUP_TIME, amount: n }))];

const TWENTY_SEVEN = [
  ...TRIPS,
  ...Array.from({ length: 27 }, (_, index) =>
    toDeliveryStatement({ n: index + 1, customer: 1, at: `2026-05-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`, isVoided: index === 0 })
  ),
];

const toListCase = (name: string, query: TJson, { setup = LISTED, actor = AS_OWNER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: { query },
  setup: [...TRIP_SHELF, ...setup],
  now: NOW,
  ...actor,
});

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...TRIP_SHELF, ...LISTED], now: NOW })),
  toListCase("every delivery, newest first, with voided ones", {}),
  toListCase("no deliveries", {}, { setup: [] }),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toListCase("one customer", { customerId: toCustomerId(2) }),
  toListCase("one customer in capitals", { customerId: toCustomerId(2).toUpperCase() }),
  toListCase("an unknown customer", { customerId: UNKNOWN_CUSTOMER_ID }),
  toListCase("one trip", { tripId: toTripId(2) }),
  toListCase("one trip in capitals", { tripId: toTripId(2).toUpperCase() }),
  toListCase("an unknown trip", { tripId: toTripId(999) }),
  toListCase("a customer and a trip", { customerId: toCustomerId(1), tripId: toTripId(2) }),
  toListCase("empty filters", { customerId: "", tripId: "" }),
  toListCase("null filters", { customerId: null, tripId: null }),
  toListCase("deposits collected for each delivery", {}, { setup: DEPOSITS }),
  toListCase("deliveries of one instant", {}, { setup: TIED }),
  toListCase("the first page of deliveries of one instant", { pageSize: 3 }, { setup: TIED }),
  toListCase("the second page of deliveries of one instant", { page: 2, pageSize: 3 }, { setup: TIED }),
  toListCase("more deliveries than a page", {}, { setup: TWENTY_SEVEN }),
  toListCase("the second page", { page: 2 }, { setup: TWENTY_SEVEN }),
  toListCase("a rider sees only deliveries of own trips", {}, { actor: AS_RIDER }),
  toListCase("a rider and a customer", { customerId: toCustomerId(2) }, { actor: AS_RIDER }),
  toListCase("a rider asks for the own trip", { tripId: toTripId(1) }, { actor: AS_RIDER }),
  toListCase("a rider asks for the trip of another", { tripId: toTripId(2) }, { actor: AS_RIDER }),
  toListCase("a rider asks for the trip of another in capitals", { tripId: toTripId(2).toUpperCase() }, { actor: AS_RIDER }),
  toListCase("a rider asks for an unknown trip", { tripId: toTripId(999) }, { actor: AS_RIDER }),
  toListCase("a rider asks for a bad trip and a bad page", { tripId: toTripId(2), page: 0 }, { actor: AS_RIDER }),
  toListCase(
    "a rider with the view permission asks for the trip of another",
    { tripId: toTripId(2) },
    {
      actor: AS_RIDER,
      setup: [...LISTED, ...toOverrideStatements({ employeeId: RIDER_ID, effect: "grant", codes: ["trips.view"] })],
    }
  ),
  toListCase("a cashier sees every delivery", {}, { actor: AS_CASHIER }),
  toListCase("a customer id that is no id", { customerId: "customer" }),
  toListCase("a trip id that is no id", { tripId: "trip" }),
  toListCase("a number as customer id", { customerId: 1 }),
  toListCase("a number as trip id", { tripId: 1 }),
  toListCase("a bad page and pageSize", { page: 0, pageSize: 0 }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and customer", { q: "a".repeat(101), customerId: "x" }),
  toListCase("a bad customer and trip", { customerId: "x", tripId: "x" }),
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

export const deliveryCases: TCasesByFunction = {
  list_deliveries: { ...rpcContract.list_deliveries, cases: LIST_CASES, races: [] },
};
