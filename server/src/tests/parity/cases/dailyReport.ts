import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, HELPER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toDayEdges } from "./support/toDayEdges.ts";
import { toDeliveryId } from "./support/toDeliveryId.ts";
import { toDeliveryLineStatement } from "./support/toDeliveryLineStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toDepositEntryStatement } from "./support/toDepositEntryStatement.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toExpenseStatement } from "./support/toExpenseStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toSqlText } from "./support/toSqlText.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";
import { toTripStatement } from "./support/toTripStatement.ts";

type TPaymentType = "cash" | "e_wallet" | "credit";
type TLine = { product?: number; qty: number; price: number };
type TSaleSetup = { n: number; at?: string; session?: number; amount?: number; type?: TPaymentType; isVoided?: boolean; lines?: readonly TLine[] };
type TDeliverySetup = Omit<TSaleSetup, "session"> & { trip?: number };
type TPaymentSetup = {
  n: number;
  at?: string;
  amount: number;
  source?: "trip" | "drawer" | "owner";
  session?: number;
  method?: "cash" | "e_wallet";
  isVoided?: boolean;
};
type TVoidRefundSetup = { n: number; session: number; amount: number; method?: "cash" | "e_wallet" };
type TLocation = "station" | "rider" | "customer" | "external";
type TMovementSetup = {
  n: number;
  at?: string;
  by?: string;
  type?: "purchased" | "to_rider" | "to_customer" | "collected" | "returned" | "damaged" | "lost" | "retired" | "filled";
  containerType?: string;
  qty: number;
  isFull?: boolean;
  from?: TLocation;
  to?: TLocation;
};

const DATE = "2026-06-10";
const NOW = "2026-06-15T04:00:00.000Z";
const NOON = "2026-06-10T04:00:00.000Z";

const TABLES = [
  "walk_in_sale_lines",
  "walk_in_sales",
  "delivery_lines",
  "deliveries",
  "deposit_entries",
  "payments",
  "void_refunds",
  "trips",
  "expenses",
  "container_movements",
  "drawer_sessions",
];

const EDGES = toDayEdges(DATE).map((at, index) => ({ n: index + 1, at }));

const toWalkInId = (n: number) => `00000000-0000-4000-b510-${String(n).padStart(12, "0")}`;

const toSale = ({ n, at = NOON, session = 1, amount = 7, type = "cash", isVoided = false, lines = [] }: TSaleSetup) => [
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, amount, payment_type, voided_at)
    values ('${toWalkInId(n)}', '${at}', '${SETUP_TIME}', '${toDrawerSessionId(session)}', ${amount}, '${type}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`,
  ...lines.map(
    ({ product = 1, qty, price }) =>
      `insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price)
        values ('${toWalkInId(n)}', '${toStockProductId(product)}', ${qty}, ${price})`
  ),
];

const toDelivery = ({ n, at = NOON, trip = 1, amount = 9, type = "cash", isVoided = false, lines = [] }: TDeliverySetup) => [
  toDeliveryStatement({ n, at, trip, amount, type, isVoided, customer: 1 }),
  ...lines.map(({ product = 1, qty, price }) =>
    toDeliveryLineStatement({ delivery: n, productId: toStockProductId(product), qty, unitPrice: price, empties: 3 })
  ),
];

const toPayment = ({ n, at = NOON, amount, source = "owner", session, method = "cash", isVoided = false }: TPaymentSetup) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, drawer_session_id, method, voided_at)
    values ('00000000-0000-4000-b520-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${toCustomerId(1)}', ${amount}, '${OWNER_ID}', '${source}',
      ${toSqlText(session === undefined ? undefined : toDrawerSessionId(session))}, '${method}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;

const toVoidRefund = ({ n, session, amount, method = "cash" }: TVoidRefundSetup) =>
  `insert into public.void_refunds (id, created_at, updated_at, void_id, amount, method, drawer_session_id, created_by)
    values ('00000000-0000-4000-b530-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '00000000-0000-4000-b540-${String(n).padStart(12, "0")}',
      ${amount}, '${method}', '${toDrawerSessionId(session)}', '${OWNER_ID}')`;

const toMovement = ({
  n,
  at = NOON,
  by = OWNER_ID,
  type = "to_customer",
  containerType = "round",
  qty,
  isFull = true,
  from = "station",
  to = "customer",
}: TMovementSetup) =>
  `insert into public.container_movements (id, created_at, updated_at, type, container_type, qty, "full", from_location, to_location, customer_id, rider_id,
      created_by)
    values ('00000000-0000-4000-b550-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${type}', '${containerType}', ${qty}, ${isFull}, '${from}',
      '${to}', ${from === "customer" || to === "customer" ? `'${toCustomerId(1)}'` : "null"}, ${from === "rider" || to === "rider" ? `'${RIDER_ID}'` : "null"},
      '${by}')`;

const toArrival = (movement: Omit<TMovementSetup, "type" | "from" | "to">) =>
  toMovement({ isFull: false, ...movement, type: "returned", from: "customer", to: "station" });

const SALES_SHELF = [
  ...TABLES.map((table) => `delete from public.${table}`),
  toDrawerSessionStatement({ n: 1, cashierId: CASHIER_ID }),
  toDrawerSessionStatement({ n: 2, cashierId: WASHER_ID }),
  toDrawerSessionStatement({ n: 3, cashierId: HELPER_ID }),
  toDrawerSessionStatement({ n: 4, cashierId: MULTI_ID }),
  toTripStatement({ n: 1, loadedAt: SETUP_TIME, riderId: RIDER_ID, createdBy: CASHIER_ID }),
  toTripStatement({ n: 2, loadedAt: SETUP_TIME, riderId: SECOND_RIDER_ID }),
  toTripStatement({ n: 3, loadedAt: SETUP_TIME, riderId: HELPER_ID }),
  toTripStatement({ n: 4, loadedAt: SETUP_TIME, riderId: MULTI_ID }),
  toStockProductStatement({ n: 1, name: "Water" }),
  toStockProductStatement({ n: 2, name: "Ice" }),
  toStockProductStatement({ n: 3, name: "Cup" }),
];

const EVERY_SALE = [
  ...toSale({
    n: 1,
    lines: [
      { product: 1, qty: 1, price: 3 },
      { product: 2, qty: 20, price: 2 },
      { product: 3, qty: 300, price: 2 },
    ],
  }),
  ...toSale({ n: 2, session: 4, type: "e_wallet", lines: [{ product: 1, qty: 4000, price: 2 }] }),
  ...toSale({ n: 3, type: "credit", lines: [{ product: 2, qty: 50_000, price: 1 }] }),
  ...toSale({ n: 4, session: 2, type: "credit", lines: [{ product: 2, qty: 11, price: 11 }] }),
  ...toSale({ n: 5, isVoided: true, lines: [{ qty: 13, price: 13 }] }),
  ...toSale({ n: 6, type: "e_wallet", amount: 1700 }),
  ...toSale({ n: 7, at: "2026-06-08T04:00:00.000Z", lines: [{ qty: 17, price: 17 }] }),
  ...toSale({ n: 8, at: "2026-06-12T04:00:00.000Z", lines: [{ qty: 19, price: 19 }] }),
  ...toDelivery({
    n: 1,
    lines: [
      { product: 1, qty: 600_000, price: 1 },
      { product: 3, qty: 23, price: 23 },
    ],
  }),
  ...toDelivery({ n: 2, trip: 4, type: "e_wallet", lines: [{ product: 2, qty: 29, price: 29 }] }),
  ...toDelivery({ n: 3, trip: 2, type: "credit", lines: [{ product: 1, qty: 31, price: 31 }] }),
  ...toDelivery({ n: 4, trip: 2, type: "credit", lines: [{ product: 1, qty: 37, price: 37 }] }),
  ...toDelivery({ n: 5, isVoided: true, lines: [{ qty: 41, price: 41 }] }),
  ...toDelivery({ n: 6, type: "credit", amount: 1900 }),
  ...toDelivery({ n: 7, at: "2026-06-08T04:00:00.000Z", lines: [{ qty: 43, price: 43 }] }),
  ...toDelivery({ n: 8, at: "2026-06-12T04:00:00.000Z", lines: [{ qty: 47, price: 47 }] }),
];

const SALE_EDGES = EDGES.flatMap(({ n, at }) => [
  ...toSale({ n, at, lines: [{ qty: 10 ** n, price: 3 }] }),
  ...toDelivery({ n, at, lines: [{ product: 2, qty: 2 * 10 ** n, price: 7 }] }),
]);

const LARGE_SALES = [
  ...toSale({ n: 1, lines: [{ qty: 2_000_000, price: 2000 }] }),
  ...toSale({ n: 2, type: "e_wallet", lines: [{ qty: 3_000_000, price: 1000 }] }),
  ...toSale({ n: 3, type: "credit", lines: [{ qty: 2_500_001, price: 1000 }] }),
  ...toDelivery({ n: 1, lines: [{ qty: 2_100_000_001, price: 1 }] }),
  ...toDelivery({ n: 2, lines: [{ qty: 2_100_000_000, price: 2 }] }),
];

const FAMILIES = [
  toStockProductStatement({ n: 10, name: "Gallon" }),
  toStockProductStatement({ n: 11, name: "Aqua", parent: 10, label: "small" }),
  toStockProductStatement({ n: 12, name: "Zinc", parent: 10, label: "Large" }),
  toStockProductStatement({ n: 13, name: "Gallon", parent: 10, label: "medium" }),
  toStockProductStatement({ n: 14, name: "Gallon", parent: 10, label: "Ñ" }),
  toStockProductStatement({ n: 15, name: "Beta", parent: 10, label: "Nut" }),
  toStockProductStatement({ n: 20, name: "Single" }),
  toStockProductStatement({ n: 30, name: "Nora" }),
  toStockProductStatement({ n: 31, name: "A label of Nora", parent: 30, label: "one" }),
  toStockProductStatement({ n: 32, name: "zeta" }),
  toStockProductStatement({ n: 33, name: "Alpha" }),
  toStockProductStatement({ n: 34, name: "alpha" }),
  toStockProductStatement({ n: 35, name: "Ñandu" }),
  toStockProductStatement({ n: 37, name: "Twin" }),
  toStockProductStatement({ n: 36, name: "Twin" }),
  toStockProductStatement({ n: 38, name: "M parent", isActive: false }),
  toStockProductStatement({ n: 39, name: "Z child", parent: 38, label: "two" }),
];

const FAMILY_SALES = [
  ...FAMILIES,
  ...toSale({
    n: 1,
    lines: [
      { product: 10, qty: 1, price: 50 },
      { product: 11, qty: 2, price: 300 },
      { product: 13, qty: 4, price: 100 },
      { product: 14, qty: 5, price: 100 },
      { product: 15, qty: 6, price: 7 },
      { product: 20, qty: 8, price: 125 },
      ...[37, 32, 34, 31, 35, 33, 39, 36].map((product) => ({ product, qty: 2, price: 45 })),
    ],
  }),
  ...toDelivery({ n: 1, lines: [{ product: 12, qty: 3, price: 200 }] }),
];

const TIED_EMPLOYEES = [
  `update public.employees set first_name = 'Ana', last_name = 'Cruz' where id in ('${WASHER_ID}', '${CASHIER_ID}', '${RIDER_ID}', '${SECOND_RIDER_ID}')`,
  `update public.employees set first_name = 'ana', last_name = 'Abad' where id = '${HELPER_ID}'`,
  `update public.employees set first_name = 'Zoe', last_name = 'Abad' where id = '${MULTI_ID}'`,
  ...[2, 3, 1].flatMap((session, index) => toSale({ n: index + 1, session, lines: [{ qty: 2 + index, price: 60 / (2 + index) }] })),
  ...toSale({ n: 4, session: 4, lines: [{ qty: 1, price: 61 }] }),
  ...[2, 3, 1].flatMap((trip, index) => toDelivery({ n: index + 1, trip, lines: [{ qty: 2 + index, price: 120 / (2 + index) }] })),
  ...toDelivery({ n: 4, trip: 4, lines: [{ qty: 1, price: 121 }] }),
];

const TWO_SESSIONS_OF_ONE_CASHIER = [
  toDrawerSessionStatement({ n: 5, cashierId: CASHIER_ID }),
  ...toSale({ n: 1, session: 1, lines: [{ qty: 2, price: 30 }] }),
  ...toSale({ n: 2, session: 5, lines: [{ qty: 3, price: 400 }] }),
];

const ONE_ID = [
  ...toSale({ n: 1, lines: [{ qty: 2, price: 30 }] }),
  ...toDelivery({ n: 1, lines: [{ qty: 3, price: 400 }] }),
  `update public.deliveries set id = '${toWalkInId(1)}' where id = '${toDeliveryId(1)}'`,
  `update public.delivery_lines set delivery_id = '${toWalkInId(1)}' where delivery_id = '${toDeliveryId(1)}'`,
];

const CLOSING_SHELF = TABLES.map((table) => `delete from public.${table}`);

type TSessionSums = { session: number; factors: readonly number[] };

const toSessionSums = ({ session, factors }: TSessionSums) =>
  factors.flatMap((factor, index) => {
    const n = session * 100 + index;

    return [
      ...toSale({ n: n * 10, session, amount: factor }),
      ...toSale({ n: n * 10 + 1, session, amount: factor * 10, type: "e_wallet" }),
      ...toSale({ n: n * 10 + 2, session, amount: factor * 100, type: "credit" }),
      toDepositEntryStatement({ n: n * 10, amount: factor * 1000, method: "cash", drawerSessionId: toDrawerSessionId(session) }),
      toPayment({ n: n * 10, source: "drawer", session, amount: factor * 10_000 }),
      toPayment({ n: n * 10 + 1, source: "drawer", session, amount: factor * 100_000, method: "e_wallet" }),
      toTripStatement({ n, loadedAt: SETUP_TIME, sessionId: toDrawerSessionId(session), cashRemitted: factor * 1_000_000 }),
      toExpenseStatement({ n, source: "drawer", session, amount: factor * 10_000_000 }),
      toDepositEntryStatement({
        n: n * 10 + 1,
        amount: factor * 100_000_000,
        kind: "refunded",
        method: "cash",
        drawerSessionId: toDrawerSessionId(session),
      }),
      toVoidRefund({ n, session, amount: factor * 1_000_000_000 }),
    ];
  });

const LEFT_OUT = [
  ...toSale({ n: 1, amount: 7, isVoided: true }),
  ...toSale({ n: 2, amount: 70, type: "e_wallet", isVoided: true }),
  ...toSale({ n: 3, amount: 700, type: "credit", isVoided: true }),
  toDepositEntryStatement({ n: 1, amount: 7001, method: "e_wallet", drawerSessionId: toDrawerSessionId(1) }),
  toDepositEntryStatement({ n: 2, amount: 7002, kind: "waived", drawerSessionId: toDrawerSessionId(1) }),
  toDepositEntryStatement({ n: 3, amount: 7003, kind: "forfeited", drawerSessionId: toDrawerSessionId(1) }),
  toDepositEntryStatement({ n: 4, amount: 7004, kind: "refunded", method: "e_wallet", drawerSessionId: toDrawerSessionId(1) }),
  toPayment({ n: 1, source: "drawer", session: 1, amount: 70_000, isVoided: true }),
  toPayment({ n: 2, source: "drawer", session: 1, amount: 700_000, method: "e_wallet", isVoided: true }),
  toExpenseStatement({ n: 1, source: "drawer", session: 1, amount: 70_000_000, deletedAt: SETUP_TIME }),
  toVoidRefund({ n: 1, session: 1, amount: 700_000_000, method: "e_wallet" }),
];

const DAY_START = "2026-06-09T16:00:00.000Z";
const DAY_END = "2026-06-10T16:00:00.000Z";

const THREE_SESSIONS = [
  toDrawerSessionStatement({
    n: 1,
    openedAt: "2026-06-10T01:00:00.000Z",
    openingCash: 11,
    closedAt: "2026-06-10T20:00:00.000Z",
    countedCash: 5000,
    expectedCash: 5432,
    variance: -432,
  }),
  toDrawerSessionStatement({
    n: 2,
    cashierId: WASHER_ID,
    openedAt: DAY_START,
    openingCash: 220,
    closedAt: "2026-06-10T02:00:00.000Z",
    countedCash: 60_000,
    variance: 90,
  }),
  toDrawerSessionStatement({ n: 3, cashierId: HELPER_ID, openedAt: "2026-06-10T15:59:59.999Z", openingCash: 3300 }),
  toDrawerSessionStatement({ n: 4, cashierId: MULTI_ID, openedAt: "2026-06-09T15:59:59.999Z", openingCash: 44_000 }),
  toDrawerSessionStatement({ n: 5, cashierId: OWNER_ID, openedAt: DAY_END, openingCash: 550_000 }),
  ...toSessionSums({ session: 1, factors: [1, 2] }),
  ...toSessionSums({ session: 2, factors: [1] }),
  ...toSessionSums({ session: 3, factors: [2, 2] }),
  ...toSessionSums({ session: 4, factors: [1] }),
  ...toSessionSums({ session: 5, factors: [2] }),
  ...LEFT_OUT,
  toMovement({ n: 1, by: CASHIER_ID, qty: 3 }),
  toArrival({ n: 2, by: CASHIER_ID, qty: 20 }),
  toMovement({ n: 3, by: WASHER_ID, at: "2026-06-10T01:30:00.000Z", qty: 400, containerType: "slim" }),
  toArrival({ n: 4, by: WASHER_ID, at: "2026-06-10T01:30:00.000Z", qty: 5000, containerType: "slim" }),
];

const PAST_MIDNIGHT = [
  toDrawerSessionStatement({
    n: 1,
    openedAt: "2026-06-10T10:00:00.000Z",
    closedAt: "2026-06-10T18:00:00.000Z",
    openingCash: 5,
    countedCash: 6,
    expectedCash: 7,
    variance: -1,
  }),
  toDrawerSessionStatement({ n: 2, cashierId: WASHER_ID, openedAt: "2026-06-10T10:00:00.000Z", openingCash: 8 }),
  ...[1, 2].flatMap((session) => [
    ...toSale({ n: session * 10, at: "2026-06-10T17:00:00.000Z", session, amount: session * 30 }),
    ...toSale({ n: session * 10 + 1, at: "2026-06-12T17:00:00.000Z", session, amount: session * 400, type: "credit" }),
    toPayment({ n: session, at: "2026-06-10T17:00:00.000Z", source: "drawer", session, amount: session * 5000 }),
  ]),
  ...[CASHIER_ID, WASHER_ID].flatMap((by, index) => [
    toMovement({ n: index * 10 + 1, by, at: "2026-06-10T15:59:59.999Z", qty: 1 }),
    toMovement({ n: index * 10 + 2, by, at: DAY_END, qty: 20 }),
    toArrival({ n: index * 10 + 3, by, at: "2026-06-10T17:00:00.000Z", qty: 300 }),
    toArrival({ n: index * 10 + 4, by, at: "2026-06-10T15:59:59.999Z", qty: 4000 }),
  ]),
];

const MOVEMENT_TIMES = [
  "2026-06-10T00:59:59.999Z",
  "2026-06-10T01:00:00.000Z",
  "2026-06-10T01:00:00.001Z",
  "2026-06-10T02:59:59.999Z",
  "2026-06-10T03:00:00.000Z",
  "2026-06-10T03:00:00.001Z",
  "2026-06-10T05:00:00.000Z",
  "2026-06-10T05:00:00.001Z",
];

const BACK_TO_BACK = [
  toDrawerSessionStatement({ n: 1, openedAt: "2026-06-10T01:00:00.000Z", closedAt: "2026-06-10T03:00:00.000Z" }),
  toDrawerSessionStatement({ n: 2, openedAt: "2026-06-10T03:00:00.000Z", closedAt: "2026-06-10T05:00:00.000Z" }),
  toDrawerSessionStatement({ n: 3, cashierId: WASHER_ID, openedAt: "2026-06-10T06:00:00.000Z" }),
  ...MOVEMENT_TIMES.flatMap((at, index) => [
    toMovement({ n: index + 1, at, by: CASHIER_ID, qty: 10 ** index }),
    toArrival({ n: index + 11, at, by: CASHIER_ID, qty: 2 * 10 ** index }),
    toMovement({ n: index + 21, at, by: WASHER_ID, qty: 3 * 10 ** index }),
  ]),
  toMovement({ n: 31, at: "2026-06-10T02:00:00.000Z", by: CASHIER_ID, type: "filled", qty: 70, from: "station", to: "station" }),
  toMovement({ n: 32, at: "2026-06-10T02:00:00.000Z", by: CASHIER_ID, qty: 700, from: "rider", to: "customer" }),
  toMovement({ n: 33, at: "2026-06-10T02:00:00.000Z", by: CASHIER_ID, type: "collected", qty: 7000, from: "customer", to: "rider", isFull: false }),
  toMovement({ n: 34, at: "2026-06-10T02:00:00.000Z", by: CASHIER_ID, type: "lost", qty: 40_000, to: "external" }),
  toMovement({ n: 35, at: "2026-06-10T02:00:00.000Z", by: CASHIER_ID, type: "purchased", qty: 50_000, from: "external", to: "station" }),
];

const OPENED_TOGETHER = [
  toDrawerSessionStatement({ n: 3, cashierId: CASHIER_ID, openedAt: NOON, openingCash: 1 }),
  toDrawerSessionStatement({ n: 1, cashierId: WASHER_ID, openedAt: NOON, openingCash: 20 }),
  toDrawerSessionStatement({ n: 4, cashierId: HELPER_ID, openedAt: NOON, openingCash: 300 }),
  toDrawerSessionStatement({ n: 2, cashierId: MULTI_ID, openedAt: NOON, openingCash: 4000 }),
];

const LAST_ID_FIRST = [
  toDrawerSessionStatement({ n: 1, openedAt: "2026-06-10T03:00:00.000Z", openingCash: 1 }),
  toDrawerSessionStatement({ n: 2, cashierId: WASHER_ID, openedAt: "2026-06-10T02:00:00.000Z", openingCash: 20 }),
  toDrawerSessionStatement({ n: 3, cashierId: HELPER_ID, openedAt: "2026-06-10T01:00:00.000Z", openingCash: 300 }),
];

const OWNER_MONEY = [
  ...toDelivery({ n: 1, amount: 1 }),
  ...toDelivery({ n: 2, amount: 20, type: "e_wallet" }),
  ...toDelivery({ n: 3, amount: 300, type: "credit" }),
  ...toDelivery({ n: 4, amount: 300, type: "credit" }),
  ...toDelivery({ n: 5, amount: 2 }),
  ...toDelivery({ n: 6, amount: 7000, isVoided: true }),
  ...toDelivery({ n: 7, amount: 70_000, type: "e_wallet", isVoided: true }),
  ...toDelivery({ n: 8, amount: 700_000, type: "credit", isVoided: true }),
  toPayment({ n: 1, amount: 4 }),
  toPayment({ n: 2, amount: 50, method: "e_wallet" }),
  toPayment({ n: 3, amount: 3 }),
  toPayment({ n: 4, amount: 6000, isVoided: true }),
  toPayment({ n: 5, amount: 60_000, method: "e_wallet", isVoided: true }),
  toPayment({ n: 6, amount: 800_000, source: "drawer" }),
  toPayment({ n: 7, amount: 9_000_000, source: "trip" }),
  toExpenseStatement({ n: 1, amount: 6, date: DATE }),
  toExpenseStatement({ n: 2, amount: 70, date: DATE }),
  toExpenseStatement({ n: 3, amount: 800, date: DATE, deletedAt: SETUP_TIME }),
  toExpenseStatement({ n: 4, amount: 9000, date: DATE, source: "drawer" }),
  toExpenseStatement({ n: 5, amount: 10_000, date: "2026-06-09", createdAt: NOON }),
  toExpenseStatement({ n: 6, amount: 200_000, date: "2026-06-11", createdAt: NOON }),
];

const CLOSING_EDGES = EDGES.flatMap(({ n, at }) => [
  toDrawerSessionStatement({ n, cashierId: [CASHIER_ID, WASHER_ID, HELPER_ID, MULTI_ID][n - 1], openedAt: at, openingCash: 10 ** n }),
  ...toDelivery({ n, at, amount: 2 * 10 ** n }),
  toPayment({ n, at, amount: 3 * 10 ** n }),
  toMovement({ n, at, qty: 4 * 10 ** n }),
  toArrival({ n: n + 10, at, qty: 5 * 10 ** n }),
]);

const LARGE_CLOSING = [
  toDrawerSessionStatement({ n: 1, openedAt: NOON, openingCash: 2_000_000_000 }),
  toDrawerSessionStatement({
    n: 2,
    cashierId: WASHER_ID,
    openedAt: NOON,
    openingCash: 2_000_000_001,
    closedAt: DAY_END,
    countedCash: 2_000_000_002,
    expectedCash: 2_000_000_003,
    variance: -2_000_000_004,
  }),
  toDrawerSessionStatement({
    n: 3,
    cashierId: HELPER_ID,
    openedAt: NOON,
    closedAt: DAY_END,
    countedCash: 2_000_000_005,
    expectedCash: 2_000_000_006,
    variance: -2_000_000_007,
  }),
  ...[1, 2].flatMap((n) => [
    ...toSale({ n, amount: 2_000_000_008 }),
    ...toDelivery({ n, amount: 2_000_000_009 }),
    toPayment({ n, amount: 2_000_000_010 }),
    toExpenseStatement({ n, amount: 2_000_000_011, date: DATE }),
  ]),
];

const CONTAINERS = [
  "insert into public.container_types (code, deliverable, deposit_amount) values ('Barrel', true, 0), ('jar', false, 0), ('ñ', true, 0), ('a_b', true, 0)",
  toMovement({ n: 1, at: "2026-06-09T15:59:59.999Z", type: "purchased", qty: 1, from: "external", to: "station" }),
  toMovement({ n: 2, at: "2026-06-09T15:59:59.999Z", type: "purchased", qty: 20, from: "external", to: "station", isFull: false }),
  toMovement({ n: 3, at: DAY_START, qty: 300 }),
  toArrival({ n: 4, qty: 4000 }),
  toMovement({ n: 5, type: "filled", qty: 50_000, from: "station", to: "station" }),
  toMovement({ n: 6, type: "to_rider", qty: 600_000, to: "rider" }),
  toArrival({ n: 7, at: "2026-06-10T15:59:59.999Z", qty: 7_000_000, isFull: true }),
  toMovement({ n: 8, at: DAY_END, qty: 80_000_000 }),
  toMovement({ n: 9, qty: 11, containerType: "slim" }),
  toMovement({ n: 10, type: "damaged", qty: 220, containerType: "slim", to: "external", isFull: false }),
  toMovement({ n: 11, qty: 3300, containerType: "Barrel", from: "rider" }),
  toMovement({ n: 12, at: "2026-06-01T00:00:00.000Z", type: "filled", qty: 44_000, containerType: "jar", from: "station", to: "station" }),
  toArrival({ n: 13, qty: 9, containerType: "jar" }),
];

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER; now?: string };

const AS_HOLDER = { actorId: WASHER_ID, workspace: "owner" };

const toCases = (shelf: readonly string[], rows: readonly string[]) => {
  const toCase = (name: string, query: TJson, { setup = rows, actor = AS_OWNER, now = NOW }: TCaseOptions = {}): TWrittenCase => ({
    name,
    args: { query },
    setup: [...shelf, ...setup],
    now,
    ...actor,
  });

  const shared = [
    toCase("no date just before midnight in Manila", {}, { now: "2026-06-10T15:59:59.999Z" }),
    toCase("no date at midnight in Manila", {}, { now: DAY_START }),
    toCase("no date on the next day", {}, { now: DAY_END }),
    toCase("a null date", { date: null }, { now: NOON }),
    toCase("an empty date", { date: "" }, { now: NOON }),
    toCase("a null query", null, { now: NOON }),
    toCase("a text as query", DATE, { now: NOON }),
    toCase("a list as query", [DATE], { now: NOON }),
    toCase("a date in the future", { date: "2031-01-01" }),
    toCase("a day without rows", { date: DATE }, { setup: [] }),
    ...["2026-02-30", "10/03/2026", " ", "0000-01-01", 20260610, "2026-06-10T00:00:00Z", " 2026-06-10", "2026-6-10", true, [DATE], { day: DATE }].map((date) =>
      toCase(`the date ${JSON.stringify(date)}`, { date })
    ),
    toCase("an employee with only reports.view", { date: DATE }, { setup: [...rows, ...toHolderStatements(["reports.view"])], actor: AS_HOLDER }),
    toCase("an employee with only sales.view", { date: DATE }, { setup: [...rows, ...toHolderStatements(["sales.view"])], actor: AS_HOLDER }),
    toCase("an employee without the permission and a bad date", { date: "June" }, { setup: toHolderStatements(["sales.view"]), actor: AS_HOLDER }),
  ];

  return { toCase, shared };
};

const sales = toCases(SALES_SHELF, EVERY_SALE);
const closing = toCases(CLOSING_SHELF, THREE_SESSIONS);

export const dailyReportCases: TCasesByFunction = {
  get_daily_sales_report: {
    ...rpcContract.get_daily_sales_report,
    cases: [
      sales.toCase("every channel, payment type, product and employee", { date: DATE }),
      ...sales.shared,
      sales.toCase("the edges of the day", { date: DATE }, { setup: SALE_EDGES }),
      sales.toCase("sums above the integer limit", { date: DATE }, { setup: LARGE_SALES }),
      sales.toCase("families by their combined amount, and every tie", { date: DATE }, { setup: FAMILY_SALES }),
      sales.toCase("employees with one amount and one name", { date: DATE }, { setup: TIED_EMPLOYEES }),
      sales.toCase("two sessions of one cashier", { date: DATE }, { setup: TWO_SESSIONS_OF_ONE_CASHIER }),
      sales.toCase("a delivery and a walk-in sale with one id", { date: DATE }, { setup: ONE_ID }),
    ],
    races: [],
  },
  get_daily_closing_report: {
    ...rpcContract.get_daily_closing_report,
    cases: [
      closing.toCase("every sum of three sessions", { date: DATE }),
      ...closing.shared,
      closing.toCase("sessions past midnight", { date: DATE }, { setup: PAST_MIDNIGHT }),
      closing.toCase("the day after sessions past midnight", { date: "2026-06-11" }, { setup: PAST_MIDNIGHT }),
      closing.toCase("movements at the limits of two sessions", { date: DATE }, { setup: BACK_TO_BACK }),
      closing.toCase("sessions opened at one moment", { date: DATE }, { setup: OPENED_TOGETHER }),
      closing.toCase("sessions in the order they opened", { date: DATE }, { setup: LAST_ID_FIRST }),
      closing.toCase("deliveries, collections and expenses of the owner", { date: DATE }, { setup: OWNER_MONEY }),
      closing.toCase("the edges of the day", { date: DATE }, { setup: CLOSING_EDGES }),
      closing.toCase("sums above the integer limit", { date: DATE }, { setup: LARGE_CLOSING }),
      closing.toCase("every container type", { date: DATE }, { setup: CONTAINERS }),
      closing.toCase("the day after the container moves", { date: "2026-06-11" }, { setup: CONTAINERS }),
    ],
    races: [],
  },
};
