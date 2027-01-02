import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryId } from "./support/toDeliveryId.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toSqlText } from "./support/toSqlText.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";
import { toTripId } from "./support/toTripId.ts";

type TWalkInSetup = {
  n: number;
  at?: string;
  session?: number;
  customer?: number;
  amount?: number;
  type?: "cash" | "e_wallet" | "credit";
  isVoided?: boolean;
};

type TLineSetup = { product: number; qty: number };

type TVoidSetup = { n: number; refType: "walk_in_sale" | "delivery"; refId: string; status: "pending" | "approved" | "rejected" };

const NOW = "2026-06-15T04:00:00.000Z";
const SAME_TIME = "2026-06-05T00:00:00.000Z";

const toWalkInId = (n: number) => `00000000-0000-4000-b110-${String(n).padStart(12, "0")}`;
const toVoidId = (n: number) => `00000000-0000-4000-b120-${String(n).padStart(12, "0")}`;

const toWalkInStatement = ({ n, at = SAME_TIME, session = 1, customer, amount = 1000, type = "cash", isVoided = false }: TWalkInSetup) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, customer_id, amount, payment_type, voided_at)
    values ('${toWalkInId(n)}', '${at}', '${SETUP_TIME}', '${toDrawerSessionId(session)}',
      ${toSqlText(customer === undefined ? undefined : toCustomerId(customer))}, ${amount}, '${type}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;

const toWalkInLines = (sale: number, lines: readonly TLineSetup[]) =>
  lines.map(
    ({ product, qty }) =>
      `insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price) values ('${toWalkInId(sale)}', '${toStockProductId(product)}', ${qty}, 100)`
  );

const toDeliveryLines = (delivery: number, lines: readonly TLineSetup[]) =>
  lines.map(
    ({ product, qty }) =>
      `insert into public.delivery_lines (delivery_id, product_id, qty, unit_price) values ('${toDeliveryId(delivery)}', '${toStockProductId(product)}', ${qty}, 100)`
  );

const toTripStatement = ({ n, riderId }: { n: number; riderId: string }) =>
  `insert into public.trips (id, created_at, updated_at, rider_id, created_by, status, loaded_at)
    values ('${toTripId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${riderId}', '${OWNER_ID}', 'reconciled', '${SETUP_TIME}')`;

const toVoidStatement = ({ n, refType, refId, status }: TVoidSetup) =>
  `insert into public.voids (id, created_at, updated_at, ref_type, ref_id, reason, requested_by, status, amount)
    values ('${toVoidId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${refType}', '${refId}', 'Wrong item', '${OWNER_ID}', '${status}', 1000)`;

const SHELF = [
  ...["walk_in_sale_lines", "walk_in_sales", "delivery_lines", "deliveries", "voids", "trips", "drawer_sessions"].map((table) => `delete from public.${table}`),
  toDrawerSessionStatement({ n: 1, cashierId: CASHIER_ID }),
  toDrawerSessionStatement({ n: 2, cashierId: WASHER_ID }),
  toTripStatement({ n: 1, riderId: RIDER_ID }),
  toTripStatement({ n: 2, riderId: SECOND_RIDER_ID }),
  toCustomerStatement({ n: 1, firstName: "  ana  maria ", lastName: " de la  Cruz " }),
  toCustomerStatement({ n: 2, firstName: "Ñora", lastName: "Zed" }),
  toStockProductStatement({ n: 1, name: "Zeta" }),
  toStockProductStatement({ n: 2, name: "alpha" }),
  toStockProductStatement({ n: 3, name: "Ñandu" }),
  toStockProductStatement({ n: 4, name: "Nora" }),
  toStockProductStatement({ n: 5, name: "Same" }),
  toStockProductStatement({ n: 6, name: "Same" }),
];

const LISTED = [
  toWalkInStatement({ n: 1, at: "2026-06-01T01:00:00.000Z", customer: 1, amount: 10 }),
  toWalkInStatement({ n: 2, at: "2026-06-02T01:00:00.000Z", session: 2, amount: 20, type: "e_wallet" }),
  toWalkInStatement({ n: 3, at: "2026-06-03T01:00:00.000Z", customer: 2, amount: 40, type: "credit" }),
  toWalkInStatement({ n: 4, at: "2026-06-04T01:00:00.000Z", amount: 80, isVoided: true }),
  toDeliveryStatement({ n: 1, at: "2026-06-01T02:00:00.000Z", customer: 2, amount: 160, type: "cash" }),
  toDeliveryStatement({ n: 2, at: "2026-06-02T02:00:00.000Z", customer: 1, trip: 2, amount: 320, type: "e_wallet" }),
  toDeliveryStatement({ n: 3, at: "2026-06-03T02:00:00.000Z", customer: 2, amount: 640 }),
  toDeliveryStatement({ n: 4, at: "2026-06-04T02:00:00.000Z", customer: 1, amount: 1280, isVoided: true }),
  ...toWalkInLines(1, [{ product: 1, qty: 1 }]),
  ...toWalkInLines(2, [{ product: 2, qty: 2 }]),
  ...toDeliveryLines(1, [{ product: 3, qty: 3 }]),
];

const toListCase = (name: string, query: TJson, setup: readonly string[] = LISTED, actor = AS_OWNER): TWrittenCase => ({
  name,
  args: { query },
  setup: [...SHELF, ...setup],
  now: NOW,
  ...actor,
});

const WALK_IN_VOIDS = [
  toWalkInStatement({ n: 1 }),
  toWalkInStatement({ n: 2 }),
  toWalkInStatement({ n: 3 }),
  toWalkInStatement({ n: 4, isVoided: true }),
  toWalkInStatement({ n: 5 }),
  toWalkInStatement({ n: 6 }),
  toWalkInStatement({ n: 7 }),
  toVoidStatement({ n: 1, refType: "walk_in_sale", refId: toWalkInId(1), status: "pending" }),
  toVoidStatement({ n: 2, refType: "walk_in_sale", refId: toWalkInId(2), status: "approved" }),
  toVoidStatement({ n: 3, refType: "walk_in_sale", refId: toWalkInId(3), status: "rejected" }),
  toVoidStatement({ n: 4, refType: "walk_in_sale", refId: toWalkInId(4), status: "pending" }),
  toVoidStatement({ n: 5, refType: "delivery", refId: toWalkInId(5), status: "pending" }),
  toVoidStatement({ n: 6, refType: "walk_in_sale", refId: toWalkInId(6), status: "rejected" }),
  toVoidStatement({ n: 7, refType: "walk_in_sale", refId: toWalkInId(6), status: "pending" }),
];

const DELIVERY_VOIDS = [
  ...[1, 2, 3, 5, 6].map((n) => toDeliveryStatement({ n, customer: 1, at: SAME_TIME })),
  toDeliveryStatement({ n: 4, customer: 1, at: SAME_TIME, isVoided: true }),
  toVoidStatement({ n: 1, refType: "delivery", refId: toDeliveryId(1), status: "pending" }),
  toVoidStatement({ n: 2, refType: "delivery", refId: toDeliveryId(2), status: "approved" }),
  toVoidStatement({ n: 3, refType: "delivery", refId: toDeliveryId(3), status: "rejected" }),
  toVoidStatement({ n: 4, refType: "delivery", refId: toDeliveryId(4), status: "approved" }),
  toVoidStatement({ n: 5, refType: "walk_in_sale", refId: toDeliveryId(5), status: "pending" }),
];

const LARGE = [
  toWalkInStatement({ n: 1, amount: 2_000_000_000 }),
  toDeliveryStatement({ n: 1, customer: 1, at: SAME_TIME, amount: 2_000_000_000 }),
  toWalkInStatement({ n: 2, amount: 1_000_000_000, isVoided: true }),
];

const DAY_EDGES = [
  toWalkInStatement({ n: 1, at: "2026-06-09T15:59:59.999Z", amount: 1 }),
  toWalkInStatement({ n: 2, at: "2026-06-09T16:00:00.000Z", amount: 2 }),
  toWalkInStatement({ n: 3, at: "2026-06-11T15:59:59.999Z", amount: 4 }),
  toWalkInStatement({ n: 4, at: "2026-06-11T16:00:00.000Z", amount: 8 }),
  toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-09T15:59:59.999Z", amount: 16 }),
  toDeliveryStatement({ n: 2, customer: 1, at: "2026-06-09T16:00:00.000Z", amount: 32 }),
  toDeliveryStatement({ n: 3, customer: 1, at: "2026-06-11T15:59:59.999Z", amount: 64 }),
  toDeliveryStatement({ n: 4, customer: 1, at: "2026-06-11T16:00:00.000Z", amount: 128 }),
];

const TIED = [
  ...[2, 4, 1, 3].map((n) => toWalkInStatement({ n, amount: n })),
  ...[3, 1, 2].map((n) => toDeliveryStatement({ n, customer: 1, at: SAME_TIME, amount: n * 10 })),
];

const TWENTY_SEVEN = Array.from({ length: 27 }, (_, index) =>
  toWalkInStatement({ n: index + 1, at: `2026-05-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`, amount: index + 1, isVoided: index === 0 })
);

const EVERY_PRODUCT = [6, 4, 1, 5, 3, 2].map((product) => ({ product, qty: product * 10 }));

const MANY_LINES = [
  toWalkInStatement({ n: 1, at: "2026-06-01T00:00:00.000Z" }),
  toWalkInStatement({ n: 2, at: "2026-06-02T00:00:00.000Z" }),
  toWalkInStatement({ n: 3, at: "2026-06-03T00:00:00.000Z" }),
  toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-04T00:00:00.000Z" }),
  toDeliveryStatement({ n: 2, customer: 1, at: "2026-06-05T00:00:00.000Z" }),
  ...toWalkInLines(1, EVERY_PRODUCT),
  ...toWalkInLines(2, [{ product: 1, qty: 1 }]),
  ...toDeliveryLines(1, EVERY_PRODUCT),
  ...toDeliveryLines(2, [{ product: 2, qty: 2 }]),
];

const ONE_ID = [
  toWalkInStatement({ n: 1, at: "2026-06-01T00:00:00.000Z" }),
  toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-02T00:00:00.000Z" }),
  ...toWalkInLines(1, [{ product: 1, qty: 1 }]),
  ...toDeliveryLines(1, [{ product: 2, qty: 2 }]),
  `update public.deliveries set id = '${toWalkInId(1)}'`,
  `update public.delivery_lines set delivery_id = '${toWalkInId(1)}'`,
  toVoidStatement({ n: 1, refType: "delivery", refId: toWalkInId(1), status: "pending" }),
];

const AS_HOLDER = { actorId: WASHER_ID, workspace: "owner" };

const PERMISSIONS = [["sales.view"], ["reports.view"], ["sales.view", "reports.view"], ["receivables.view"]];

const PAYMENT_TYPES = ["cash", "e_wallet", "credit"];
const SOURCES = ["walk_in", "delivery"];

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...SHELF, ...LISTED], now: NOW })),
  toListCase("every sale, newest first", {}),
  toListCase("no sales", {}, []),
  toListCase("q does not filter", { q: "nothing matches this" }),
  ...SOURCES.map((source) => toListCase(`the source ${source}`, { source })),
  ...PAYMENT_TYPES.map((paymentType) => toListCase(`the payment type ${paymentType}`, { paymentType })),
  toListCase("a source and a payment type", { source: "delivery", paymentType: "credit" }),
  toListCase("every filter at once", { source: "walk_in", paymentType: "e_wallet", from: "2026-06-02", to: "2026-06-02" }),
  toListCase("only voided sales total nothing", { from: "2026-06-04" }),
  toListCase("walk-in sales with every void status", {}, WALK_IN_VOIDS),
  toListCase("deliveries with every void status", {}, DELIVERY_VOIDS),
  toListCase("a total above the integer limit", {}, LARGE),
  toListCase("from the first instant to the last one of two days", { from: "2026-06-10", to: "2026-06-11" }, DAY_EDGES),
  toListCase("only from", { from: "2026-06-10" }, DAY_EDGES),
  toListCase("only to", { to: "2026-06-11" }, DAY_EDGES),
  toListCase("one day", { from: "2026-06-10", to: "2026-06-10" }, DAY_EDGES),
  toListCase("from after to", { from: "2026-06-11", to: "2026-06-10" }, DAY_EDGES),
  toListCase("sales of one instant", {}, TIED),
  toListCase("the first page of sales of one instant", { pageSize: 3 }, TIED),
  toListCase("the second page of sales of one instant", { page: 2, pageSize: 3 }, TIED),
  toListCase("the last page of sales of one instant", { page: 3, pageSize: 3 }, TIED),
  toListCase("more sales than a page", {}, TWENTY_SEVEN),
  toListCase("the second page keeps the totals", { page: 2 }, TWENTY_SEVEN),
  toListCase("a page past the end keeps the totals", { page: 3 }, TWENTY_SEVEN),
  toListCase("a filtered second page keeps the filtered totals", { page: 2, pageSize: 1, source: "walk_in", paymentType: "cash" }),
  toListCase("lines by name and then id", {}, MANY_LINES),
  toListCase("a delivery and a walk-in sale with one id", {}, ONE_ID),
  toListCase("empty filters", { from: "", to: "", paymentType: "", source: "" }),
  toListCase("null filters", { from: null, to: null, paymentType: null, source: null }),
  toListCase("a from that is no day", { from: "2026-02-30" }),
  toListCase("a from in the year zero", { from: "0000-01-01" }),
  toListCase("a from with a time", { from: "2026-06-01T00:00:00Z" }),
  toListCase("a number as from", { from: 20260601 }),
  toListCase("a to that is no day", { to: "2026-02-30" }),
  toListCase("a to that is no date", { to: "June" }),
  toListCase("an unknown payment type", { paymentType: "card" }),
  toListCase("a payment type in capitals", { paymentType: "CASH" }),
  toListCase("a number as payment type", { paymentType: 1 }),
  toListCase("an unknown source", { source: "shop" }),
  toListCase("a source with a space", { source: "walk_in " }),
  toListCase("the void name of a walk-in sale as source", { source: "walk_in_sale" }),
  toListCase("a bad page and pageSize", { page: 0, pageSize: 0 }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and from", { q: "a".repeat(101), from: "June" }),
  toListCase("a bad from and to", { from: "June", to: "July" }),
  toListCase("a bad to and payment type", { to: "June", paymentType: "card" }),
  toListCase("a bad payment type and source", { paymentType: "card", source: "shop" }),
  ...PERMISSIONS.map((codes) => toListCase(`an employee with only ${codes.join(" and ")}`, {}, [...LISTED, ...toHolderStatements(codes)], AS_HOLDER)),
  toListCase("an employee without a permission and a bad query", { page: 0 }, toHolderStatements(["receivables.view"]), AS_HOLDER),
];

export const saleCases: TCasesByFunction = {
  list_sales: {
    ...rpcContract.list_sales,
    cases: LIST_CASES,
    races: [],
  },
};
