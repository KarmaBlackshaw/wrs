import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { OTHER_ROLE_ID } from "./support/roleIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toAssignStatement } from "./support/toAssignStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toRoleStatements } from "./support/toRoleStatements.ts";
import { toSearchCases } from "./support/toSearchCases.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string }; now?: string };

type TSaleSetup = { n: number; customer?: number; at: string; amount?: number; type?: "cash" | "credit"; isVoided?: boolean };

type TPaymentSetup = { n: number; customer: number; at: string; amount: number; isVoided?: boolean };

type TAdjustmentSetup = { n: number; customer: number; at: string; amount: number };

type TDepositSetup = { n: number; customer: number; amount: number; kind: "collected" | "refunded" | "forfeited" | "waived" };

type TMovementSetup = { n: number; customer?: number; code?: string; qty: number; from?: string; to?: string };

type TCoverageSetup = { n: number; customer: number; rider?: string; from: string; until: string };

const NOW = "2026-06-15T04:00:00.000Z";
const NOW_AT_MANILA_MIDNIGHT = "2026-06-14T16:00:00.000Z";
const ONE_MS_LATER = "2026-06-15T04:00:00.001Z";

const DAYS_AGO_0 = "2026-06-15T01:00:00.000Z";
const DAYS_AGO_1 = "2026-06-14T04:00:00.000Z";
const DAYS_AGO_6 = "2026-06-09T04:00:00.000Z";
const DAYS_AGO_7 = "2026-06-08T04:00:00.000Z";
const DAYS_AGO_14 = "2026-06-01T04:00:00.000Z";
const DAYS_AGO_15 = "2026-05-31T04:00:00.000Z";
const DAYS_AGO_29 = "2026-05-17T04:00:00.000Z";
const DAYS_AGO_30 = "2026-05-16T04:00:00.000Z";
const DAYS_AGO_45 = "2026-05-01T04:00:00.000Z";
const DAYS_AGO_46 = "2026-04-30T04:00:00.000Z";
const DAYS_AGO_106 = "2026-03-01T04:00:00.000Z";

const CLEAR_CUSTOMERS = "delete from public.customers";
const CLEAR_LIMIT = "delete from public.settings where key = 'customer.creditLimit'";

const toRowId = (group: string, n: number) => `00000000-0000-4000-${group}-${String(n).padStart(12, "0")}`;

const toSqlCustomer = (customer?: number) => (customer == null ? "null" : `'${toCustomerId(customer)}'`);

const toVoidedAt = (isVoided: boolean) => (isVoided ? `'${SETUP_TIME}'` : "null");

const toSaleStatement = ({ n, customer, at, amount = 1000, type = "credit", isVoided = false }: TSaleSetup) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, customer_id, amount, payment_type, voided_at)
    values ('${toRowId("a722", n)}', '${at}', '${SETUP_TIME}', '${toRowId("a723", 1)}', ${toSqlCustomer(customer)}, ${amount}, '${type}', ${toVoidedAt(isVoided)})`;

const toPaymentStatement = ({ n, customer, at, amount, isVoided = false }: TPaymentSetup) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, voided_at)
    values ('${toRowId("a724", n)}', '${at}', '${SETUP_TIME}', '${toCustomerId(customer)}', ${amount}, '${OWNER_ID}', 'drawer', ${toVoidedAt(isVoided)})`;

const toAdjustmentStatement = ({ n, customer, at, amount }: TAdjustmentSetup) =>
  `insert into public.credit_adjustments (id, created_at, updated_at, customer_id, amount, reason, created_by, seq) overriding system value
    values ('${toRowId("a725", n)}', '${at}', '${SETUP_TIME}', '${toCustomerId(customer)}', ${amount}, 'Fix', '${OWNER_ID}', ${1000 + n})`;

const toDepositStatement = ({ n, customer, amount, kind }: TDepositSetup) =>
  `insert into public.deposit_entries (id, created_at, updated_at, customer_id, container_type, qty, amount, kind, created_by)
    values ('${toRowId("a726", n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${toCustomerId(customer)}', 'round', 1, ${amount}, '${kind}', '${OWNER_ID}')`;

const toMovementStatement = ({ n, customer, code = "round", qty, from = "station", to = "customer" }: TMovementSetup) =>
  `insert into public.container_movements (id, created_at, updated_at, type, container_type, qty, "full", from_location, to_location, customer_id, created_by)
    values ('${toRowId("a727", n)}', '${SETUP_TIME}', '${SETUP_TIME}', 'to_customer', '${code}', ${qty}, true, '${from}', '${to}',
      ${toSqlCustomer(customer)}, '${OWNER_ID}')`;

const toCoverageStatements = ({ n, customer, rider = SECOND_RIDER_ID, from, until }: TCoverageSetup) => [
  `insert into public.absences (id, created_at, updated_at, employee_id, "from", "to", created_by)
    values ('${toRowId("a728", n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${RIDER_ID}', '${from}', '${until}', '${OWNER_ID}')`,
  `insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id)
    values ('${toRowId("a728", n)}', '${toCustomerId(customer)}', '${rider}')`,
];

const toLimitStatement = (value: number | null, effectiveFrom: string) => toSettingStatement({ key: "customer.creditLimit", value, effectiveFrom });

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}) => ({
  name,
  args,
  setup,
  now,
  ...actor,
});

const toListCase = (name: string, { query, ...options }: TCaseOptions & { query?: TJson } = {}) => toCase(name, query === undefined ? {} : { query }, options);

const toGetCase = (name: string, { id = toCustomerId(1), ...options }: TCaseOptions & { id?: TJson } = {}) => toCase(name, { id }, options);

const toCustomers = (count: number) => Array.from({ length: count }, (_, index) => toCustomerStatement({ n: index + 1 }));

const THREE_CHARGES = (customer: number) => [
  toDeliveryStatement({ n: customer * 10 + 1, customer, at: DAYS_AGO_45, amount: 1000 }),
  toDeliveryStatement({ n: customer * 10 + 2, customer, at: DAYS_AGO_14, amount: 2000 }),
  toDeliveryStatement({ n: customer * 10 + 3, customer, at: DAYS_AGO_1, amount: 3000 }),
];

const DELIVERY_SUMS = [
  CLEAR_CUSTOMERS,
  ...toCustomers(2),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_45, amount: 5000, type: "cash" }),
  toDeliveryStatement({ n: 2, customer: 1, at: DAYS_AGO_46, amount: 7000, isVoided: true }),
  toDeliveryStatement({ n: 3, customer: 1, at: DAYS_AGO_14, amount: 1000 }),
  toDeliveryStatement({ n: 4, customer: 1, at: DAYS_AGO_1, amount: 2000 }),
  toDeliveryStatement({ n: 5, customer: 2, at: DAYS_AGO_1, amount: 400 }),
];

const SALE_SUMS = [
  CLEAR_CUSTOMERS,
  ...toCustomers(1),
  toSaleStatement({ n: 1, customer: 1, at: DAYS_AGO_45, amount: 5000, type: "cash" }),
  toSaleStatement({ n: 2, customer: 1, at: DAYS_AGO_46, amount: 7000, isVoided: true }),
  toSaleStatement({ n: 3, customer: 1, at: DAYS_AGO_14, amount: 1100 }),
  toSaleStatement({ n: 4, customer: 1, at: DAYS_AGO_1, amount: 2200 }),
  toSaleStatement({ n: 5, at: DAYS_AGO_46, amount: 9000 }),
];

const PAYMENT_SUMS = [
  CLEAR_CUSTOMERS,
  ...toCustomers(2),
  ...THREE_CHARGES(1),
  toPaymentStatement({ n: 1, customer: 1, at: DAYS_AGO_6, amount: 100 }),
  toPaymentStatement({ n: 2, customer: 1, at: DAYS_AGO_1, amount: 200 }),
  toPaymentStatement({ n: 3, customer: 1, at: DAYS_AGO_1, amount: 4000, isVoided: true }),
  ...THREE_CHARGES(2),
  toPaymentStatement({ n: 4, customer: 2, at: DAYS_AGO_1, amount: 1000, isVoided: true }),
];

const ADJUSTMENT_SUMS = [
  CLEAR_CUSTOMERS,
  ...toCustomers(3),
  toAdjustmentStatement({ n: 1, customer: 1, at: DAYS_AGO_45, amount: 5000 }),
  toAdjustmentStatement({ n: 2, customer: 1, at: DAYS_AGO_14, amount: 700 }),
  toAdjustmentStatement({ n: 3, customer: 1, at: DAYS_AGO_6, amount: -300 }),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_1, amount: 100 }),
  ...THREE_CHARGES(2),
  toAdjustmentStatement({ n: 4, customer: 2, at: DAYS_AGO_1, amount: -400 }),
  toAdjustmentStatement({ n: 5, customer: 2, at: DAYS_AGO_1, amount: -600 }),
  toAdjustmentStatement({ n: 6, customer: 3, at: DAYS_AGO_6, amount: -250 }),
];

const EVERY_SOURCE = [
  CLEAR_CUSTOMERS,
  ...toCustomers(1),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_29, amount: 10_000 }),
  toSaleStatement({ n: 1, customer: 1, at: DAYS_AGO_14, amount: 2000 }),
  toAdjustmentStatement({ n: 1, customer: 1, at: DAYS_AGO_6, amount: 300 }),
  toAdjustmentStatement({ n: 2, customer: 1, at: DAYS_AGO_6, amount: -40 }),
  toPaymentStatement({ n: 1, customer: 1, at: DAYS_AGO_1, amount: 5 }),
];

const PARTLY_PAID = [
  CLEAR_CUSTOMERS,
  ...toCustomers(6),
  ...[999, 1000, 1001, 2999, 3000, 6000].flatMap((amount, index) => [
    ...THREE_CHARGES(index + 1),
    toPaymentStatement({ n: index + 1, customer: index + 1, at: DAYS_AGO_1, amount }),
  ]),
];

const EARLY_AND_OVER_PAID = [
  CLEAR_CUSTOMERS,
  ...toCustomers(4),
  toPaymentStatement({ n: 1, customer: 1, at: DAYS_AGO_106, amount: 3000 }),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_45, amount: 3000 }),
  toDeliveryStatement({ n: 2, customer: 1, at: DAYS_AGO_1, amount: 500 }),
  toDeliveryStatement({ n: 3, customer: 2, at: DAYS_AGO_45, amount: 1000 }),
  toPaymentStatement({ n: 2, customer: 2, at: DAYS_AGO_1, amount: 1500 }),
  toDeliveryStatement({ n: 4, customer: 3, at: DAYS_AGO_45, amount: 1000 }),
  toPaymentStatement({ n: 3, customer: 3, at: DAYS_AGO_1, amount: 1000 }),
  toAdjustmentStatement({ n: 1, customer: 4, at: DAYS_AGO_106, amount: -500 }),
  toDeliveryStatement({ n: 5, customer: 4, at: DAYS_AGO_45, amount: 1000 }),
  toDeliveryStatement({ n: 6, customer: 4, at: DAYS_AGO_1, amount: 800 }),
];

const SAME_TIME_CUSTOMERS = [
  CLEAR_CUSTOMERS,
  ...toCustomers(2),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_45, amount: 5000 }),
  toDeliveryStatement({ n: 2, customer: 2, at: DAYS_AGO_45, amount: 1000 }),
  toPaymentStatement({ n: 1, customer: 2, at: DAYS_AGO_1, amount: 1000 }),
  toDeliveryStatement({ n: 3, customer: 2, at: DAYS_AGO_1, amount: 2000 }),
];

const AGING_TIMES = [DAYS_AGO_0, DAYS_AGO_6, DAYS_AGO_7, DAYS_AGO_14, DAYS_AGO_15, DAYS_AGO_29, DAYS_AGO_30, DAYS_AGO_45];
const MIDNIGHT_TIMES = ["2026-06-08T15:59:59.999Z", "2026-06-08T16:00:00.000Z"];

const toAgingSetup = (times: readonly string[]) => [
  CLEAR_CUSTOMERS,
  ...toCustomers(times.length),
  ...times.map((at, index) => toDeliveryStatement({ n: index + 1, customer: index + 1, at })),
];

const DUE_DAYS = [
  CLEAR_CUSTOMERS,
  ...[4, 5, 6, 0].map((interval, index) => toCustomerStatement({ n: index + 1, interval })),
  toCustomerStatement({ n: 5 }),
  toCustomerStatement({ n: 6, interval: 3 }),
  toCustomerStatement({ n: 7 }),
  ...[1, 2, 3, 4, 5].map((customer) => toDeliveryStatement({ n: customer, customer, at: "2026-06-10T04:00:00.000Z", type: "cash" })),
];

const LAST_DELIVERY = [
  CLEAR_CUSTOMERS,
  toCustomerStatement({ n: 1, interval: 3 }),
  toCustomerStatement({ n: 2, interval: 3 }),
  toCustomerStatement({ n: 3, interval: 65_535 }),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_14 }),
  toDeliveryStatement({ n: 2, customer: 1, at: "2026-06-10T04:00:00.000Z", type: "cash" }),
  toDeliveryStatement({ n: 3, customer: 1, at: DAYS_AGO_1, isVoided: true }),
  toDeliveryStatement({ n: 4, customer: 2, at: "2026-06-10T18:00:00.123Z", type: "e_wallet" }),
  toDeliveryStatement({ n: 5, customer: 3, at: DAYS_AGO_1 }),
];

const COVERAGES = [
  CLEAR_CUSTOMERS,
  ...toCustomers(7),
  ...toCoverageStatements({ n: 1, customer: 1, from: "2026-06-10", until: "2026-06-15" }),
  ...toCoverageStatements({ n: 2, customer: 2, from: "2026-06-10", until: "2026-06-14" }),
  ...toCoverageStatements({ n: 3, customer: 3, rider: MULTI_ID, from: "2026-06-22", until: "2026-06-23" }),
  ...toCoverageStatements({ n: 5, customer: 4, rider: MULTI_ID, from: "2026-06-16", until: "2026-06-17" }),
  ...toCoverageStatements({ n: 4, customer: 4, from: "2026-06-20", until: "2026-06-21" }),
  ...toCoverageStatements({ n: 7, customer: 5, rider: MULTI_ID, from: "2026-06-16", until: "2026-06-18" }),
  ...toCoverageStatements({ n: 6, customer: 5, from: "2026-06-16", until: "2026-06-17" }),
  ...toCoverageStatements({ n: 8, customer: 6, from: "2026-06-01", until: "2026-06-14" }),
  ...toCoverageStatements({ n: 9, customer: 6, rider: OWNER_ID, from: "2026-06-12", until: "2026-06-20" }),
];

const DEPOSITS = [
  CLEAR_CUSTOMERS,
  ...toCustomers(3),
  toDepositStatement({ n: 1, customer: 1, amount: 5000, kind: "collected" }),
  toDepositStatement({ n: 2, customer: 1, amount: 2000, kind: "collected" }),
  toDepositStatement({ n: 3, customer: 1, amount: 1000, kind: "refunded" }),
  toDepositStatement({ n: 4, customer: 1, amount: 300, kind: "forfeited" }),
  toDepositStatement({ n: 5, customer: 1, amount: 999, kind: "waived" }),
  toDepositStatement({ n: 6, customer: 2, amount: 70, kind: "collected" }),
];

const CONTAINERS = [
  CLEAR_CUSTOMERS,
  ...toCustomers(6),
  toMovementStatement({ n: 1, customer: 1, qty: 5 }),
  toMovementStatement({ n: 2, customer: 1, qty: 4, from: "rider" }),
  toMovementStatement({ n: 3, customer: 1, qty: 2, from: "customer", to: "rider" }),
  toMovementStatement({ n: 4, customer: 1, qty: 3, code: "slim" }),
  toMovementStatement({ n: 5, customer: 1, qty: 3, code: "slim", from: "customer", to: "station" }),
  toMovementStatement({ n: 6, qty: 50, from: "station", to: "rider" }),
  toMovementStatement({ n: 7, customer: 3, qty: 4, code: "jug" }),
  toMovementStatement({ n: 8, customer: 3, qty: 1 }),
  toMovementStatement({ n: 9, customer: 4, qty: 6, code: "jug", from: "station", to: "rider" }),
  toMovementStatement({ n: 10, customer: 5, qty: 7, from: "customer", to: "customer" }),
  toMovementStatement({ n: 11, customer: 6, qty: 2, from: "customer", to: "station" }),
];

const LIMIT_CUSTOMERS = [
  CLEAR_CUSTOMERS,
  CLEAR_LIMIT,
  toCustomerStatement({ n: 1, isCreditEnabled: true }),
  toCustomerStatement({ n: 2, creditLimit: 0, isDepositWaived: true }),
  toCustomerStatement({ n: 3, creditLimit: 900_000 }),
];

const toLimitSetup = (...settings: readonly string[]) => [...LIMIT_CUSTOMERS, ...settings];

const LIMITS = [
  { name: "no credit limit setting", setup: toLimitSetup() },
  { name: "a credit limit setting of null", setup: toLimitSetup(toLimitStatement(null, SETUP_TIME)) },
  { name: "a setting that starts exactly now counts", setup: toLimitSetup(toLimitStatement(1000, SETUP_TIME), toLimitStatement(2000, NOW)) },
  {
    name: "a setting that starts one millisecond later does not count",
    setup: toLimitSetup(toLimitStatement(1000, SETUP_TIME), toLimitStatement(2000, ONE_MS_LATER)),
  },
  { name: "of two past settings the newer one counts", setup: toLimitSetup(toLimitStatement(3000, SETUP_TIME), toLimitStatement(2000, DAYS_AGO_1)) },
  { name: "a newer setting of null hides the older number", setup: toLimitSetup(toLimitStatement(3000, SETUP_TIME), toLimitStatement(null, DAYS_AGO_1)) },
  { name: "a setting with a fraction is rounded", setup: toLimitSetup(toLimitStatement(1000.5, SETUP_TIME)) },
];

const toFilterCustomer = (n: number, changes: Omit<Parameters<typeof toCustomerStatement>[0], "n">) =>
  toCustomerStatement({ n, createdAt: `2026-02-0${n}T00:00:00.000Z`, ...changes });

const DIRECTORY = [
  CLEAR_CUSTOMERS,
  toFilterCustomer(1, { riderId: OWNER_ID }),
  toFilterCustomer(2, { riderId: RIDER_ID }),
  toFilterCustomer(3, { riderId: SECOND_RIDER_ID, status: "pending" }),
  toFilterCustomer(4, {}),
  toFilterCustomer(5, { status: "pending", interval: 1 }),
  toFilterCustomer(6, { riderId: RIDER_ID, interval: 100 }),
  toFilterCustomer(7, { riderId: MULTI_ID, interval: 2 }),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_1 }),
  toDeliveryStatement({ n: 2, customer: 2, at: DAYS_AGO_14 }),
  toPaymentStatement({ n: 1, customer: 4, at: DAYS_AGO_1, amount: 500 }),
  toDeliveryStatement({ n: 3, customer: 5, at: DAYS_AGO_15 }),
  toDeliveryStatement({ n: 4, customer: 6, at: DAYS_AGO_45 }),
  toDeliveryStatement({ n: 5, customer: 7, at: DAYS_AGO_14, type: "cash" }),
];

const toMatchCustomer = (n: number, changes: Omit<Parameters<typeof toCustomerStatement>[0], "n"> = {}) =>
  toFilterCustomer(n, { firstName: "Zeta", riderId: OWNER_ID, interval: 1, ...changes });

const ALL_FILTERS = [
  CLEAR_CUSTOMERS,
  toMatchCustomer(1),
  toMatchCustomer(2, { firstName: "Other" }),
  toMatchCustomer(3, { riderId: RIDER_ID }),
  toMatchCustomer(4, { interval: 100 }),
  toMatchCustomer(5),
  toMatchCustomer(6),
  ...[1, 2, 3, 4].map((customer) => toDeliveryStatement({ n: customer, customer, at: DAYS_AGO_7 })),
  toDeliveryStatement({ n: 5, customer: 5, at: DAYS_AGO_7, type: "cash" }),
  toDeliveryStatement({ n: 6, customer: 6, at: DAYS_AGO_1 }),
];

const ALL_FILTERS_QUERY = { q: "zeta", scope: "mine", show: "overdue", riderId: OWNER_ID, balance: "owing", aging: "7" };

const LETTER_RIDER_ID = "abcdef00-0000-4000-a000-00000000000a";

const LETTER_RIDER = [CLEAR_CUSTOMERS, toCustomerStatement({ n: 1, riderId: LETTER_RIDER_ID }), toCustomerStatement({ n: 2, riderId: RIDER_ID })];

const PENDING_MINE = [
  CLEAR_CUSTOMERS,
  toFilterCustomer(1, { riderId: OWNER_ID, status: "pending" }),
  toFilterCustomer(2, { riderId: OWNER_ID }),
  toFilterCustomer(3, { riderId: RIDER_ID, status: "pending" }),
];

const SEARCHED = [
  CLEAR_CUSTOMERS,
  toFilterCustomer(1, { firstName: "Niño", lastName: "Dela Cruz", riderId: RIDER_ID, phone: "09171112222", address: "12 Sampaguita" }),
  toFilterCustomer(2, { firstName: "Per%cent", lastName: "Santos" }),
  toFilterCustomer(3, { firstName: "Under_score", lastName: "Lim" }),
  toFilterCustomer(4, { firstName: "Back\\slash", lastName: "Tan" }),
  toFilterCustomer(5, { firstName: "Maria", lastName: "Clara", riderId: SECOND_RIDER_ID, address: "Mabini Street" }),
];

const SAME_TIME = [
  CLEAR_CUSTOMERS,
  toCustomerStatement({ n: 2 }),
  toCustomerStatement({ n: 3 }),
  toCustomerStatement({ n: 1 }),
  toCustomerStatement({ n: 4, createdAt: "2025-12-31T00:00:00.000Z" }),
  ...[1, 2, 3, 4].map((customer) => toDeliveryStatement({ n: customer, customer, at: DAYS_AGO_1 })),
];

const toFilterCase = (name: string, query: TJsonObject, actor = AS_OWNER) => toListCase(name, { query, setup: DIRECTORY, actor });

const toSearchCase = (name: string, q: string) => toListCase(name, { query: { q }, setup: SEARCHED });

const AS_MULTI_CASHIER = { actorId: MULTI_ID, workspace: "cashier" };
const AS_MULTI_RIDER = { actorId: MULTI_ID, workspace: "rider" };
const AS_RIDER = { actorId: RIDER_ID, workspace: "rider" };

const OTHER_WORKSPACES = [
  { name: "an employee with several roles in the cashier workspace", actor: AS_MULTI_CASHIER },
  { name: "an employee with several roles in the rider workspace", actor: AS_MULTI_RIDER },
  { name: "an employee with several roles in a workspace not held", actor: { actorId: MULTI_ID, workspace: "owner" } },
  { name: "the owner in the cashier workspace", actor: { actorId: OWNER_ID, workspace: "cashier" } },
  { name: "the owner in the rider workspace", actor: { actorId: OWNER_ID, workspace: "rider" } },
];

const QUERY_KEYS = ["page", "pageSize", "q", "scope", "show", "riderId", "balance", "aging"];

const WRONG_VALUES = [
  { name: "a boolean", value: true },
  { name: "a list", value: ["x"] },
  { name: "null", value: null },
  { name: "empty text", value: "" },
  { name: "only spaces", value: "   " },
];

const BAD_PAIRS: { name: string; query: TJsonObject }[] = [
  { name: "page and pageSize", query: { page: 0, pageSize: 0 } },
  { name: "pageSize and q", query: { pageSize: 0, q: "a".repeat(101) } },
  { name: "q and scope", query: { q: "a".repeat(101), scope: "x" } },
  { name: "scope and show", query: { scope: "x", show: "x" } },
  { name: "show and riderId", query: { show: "x", riderId: "x" } },
  { name: "riderId and balance", query: { riderId: "x", balance: "x" } },
  { name: "balance and aging", query: { balance: "x", aging: "x" } },
];

const BALANCE_SETUPS = [
  { name: "credit deliveries count, cash and voided ones do not", setup: DELIVERY_SUMS },
  { name: "credit walk-in sales count, cash, voided and unnamed ones do not", setup: SALE_SUMS },
  { name: "payments take off the debt, voided ones do not", setup: PAYMENT_SUMS },
  { name: "adjustments up and down", setup: ADJUSTMENT_SUMS },
  { name: "every source of the balance together", setup: EVERY_SOURCE },
  { name: "payments around the end of the first and second charge", setup: PARTLY_PAID },
  { name: "paid or lowered before the charge, paid more than owed and paid in full", setup: EARLY_AND_OVER_PAID },
  { name: "two customers with charges at the same time", setup: SAME_TIME_CUSTOMERS },
];

const DATE_SETUPS = [
  { name: "the aging bucket at each limit", setup: toAgingSetup(AGING_TIMES) },
  { name: "a charge on each side of midnight in Manila", setup: toAgingSetup(MIDNIGHT_TIMES) },
  { name: "due yesterday, today, tomorrow and without a day", setup: DUE_DAYS },
  { name: "the last delivery that is not voided sets the due day", setup: LAST_DELIVERY },
  { name: "coverage by its last day, start and absence id", setup: COVERAGES },
];

const LIST_CASES = [
  ...BALANCE_SETUPS.map(({ name, setup }) => toListCase(name, { setup })),
  ...DATE_SETUPS.map(({ name, setup }) => toListCase(name, { setup })),
  toListCase("today starts at midnight in Manila for the aging bucket", { setup: toAgingSetup(AGING_TIMES), now: NOW_AT_MANILA_MIDNIGHT }),
  toListCase("today starts at midnight in Manila for the due day", { setup: DUE_DAYS, now: NOW_AT_MANILA_MIDNIGHT }),
  toListCase("today starts at midnight in Manila for the coverage", { setup: COVERAGES, now: NOW_AT_MANILA_MIDNIGHT }),
  toListCase("overdue lists only a due day before today", { query: { show: "overdue" }, setup: DUE_DAYS }),
  toListCase("overdue uses today in Manila", { query: { show: "overdue" }, setup: DUE_DAYS, now: NOW_AT_MANILA_MIDNIGHT }),
  toListCase("deposits collected, refunded, forfeited and waived", { setup: DEPOSITS }),
  toListCase("containers in and out by type", { setup: CONTAINERS }),
  ...LIMITS.map(({ name, setup }) => toListCase(name, { setup })),

  toFilterCase("no filter lists newest first", {}),
  toFilterCase("scope mine of the owner", { scope: "mine" }),
  toFilterCase("scope mine of a rider", { scope: "mine" }, AS_RIDER),
  toFilterCase("scope mine of an employee with several roles", { scope: "mine" }, AS_MULTI_RIDER),
  toFilterCase("scope all", { scope: "all" }),
  toFilterCase("scope mine with the riderId of another rider", { scope: "mine", riderId: RIDER_ID }),
  toFilterCase("show all", { show: "all" }),
  toFilterCase("show open", { show: "open" }),
  toFilterCase("show pending", { show: "pending" }),
  toFilterCase("show overdue", { show: "overdue" }),
  toFilterCase("riderId of one rider", { riderId: RIDER_ID }),
  toListCase("riderId in capitals", { query: { riderId: LETTER_RIDER_ID.toUpperCase() }, setup: LETTER_RIDER }),
  toFilterCase("riderId of nobody", { riderId: UNKNOWN_ID }),
  toFilterCase("balance any keeps zero and negative balances", { balance: "any" }),
  toFilterCase("balance owing", { balance: "owing" }),
  toFilterCase("aging current", { aging: "current" }),
  toFilterCase("aging 7", { aging: "7" }),
  toFilterCase("aging 15", { aging: "15" }),
  toFilterCase("aging 30+", { aging: "30+" }),
  toFilterCase("aging as a number", { aging: 15 }),
  toFilterCase("a filter on a computed column with page 2", { balance: "owing", pageSize: 2, page: 2 }),
  toFilterCase("page 2 of three", { pageSize: 3, page: 2 }),
  toFilterCase("a rider sees the customers of other riders and without one", {}, AS_RIDER),
  toListCase("all filters together", { query: ALL_FILTERS_QUERY, setup: ALL_FILTERS }),
  toListCase("pending and mine together", { query: { scope: "mine", show: "pending" }, setup: PENDING_MINE }),
  toListCase("open and pending are different filters", { query: { show: "open" }, setup: PENDING_MINE }),

  ...toSearchCases({ setup: SEARCHED }),
  toSearchCase("search by phone", "1112"),
  toSearchCase("search by address", "mabini"),
  toSearchCase("search by rider name", "ramil baut"),
  toSearchCase("search across first and last name", "ria cla"),
  toSearchCase("search across the space of a name with spaces around", "  niño dela  "),
  toSearchCase("search by last name and first name in that order finds nothing", "clara maria"),
  toSearchCase("search of only spaces keeps everyone", "   "),

  toListCase("same creation time lists the higher id first", { setup: SAME_TIME }),
  toListCase("same creation time, first page of one", { query: { pageSize: 1 }, setup: SAME_TIME }),
  toListCase("same creation time, second page of one", { query: { pageSize: 1, page: 2 }, setup: SAME_TIME }),
  toListCase("same creation time with a filter, page 2", { query: { balance: "owing", pageSize: 2, page: 2 }, setup: SAME_TIME }),

  ...toPageQueryCases({ numberSearch: 917 }),
  toListCase("a number as the query means no filters", { query: 5 }),
  ...BAD_PAIRS.map(({ name, query }) => toListCase(`bad ${name} report the first`, { query })),
  ...QUERY_KEYS.flatMap((key) => WRONG_VALUES.map(({ name, value }) => toListCase(`${key} as ${name}`, { query: { [key]: value } }))),
  ...QUERY_KEYS.filter((key) => key !== "q").map((key) => toListCase(`${key} as an object`, { query: { [key]: { a: 1 } } })),
  toListCase("an unknown scope", { query: { scope: "theirs" } }),
  toListCase("a scope in capitals", { query: { scope: "Mine" } }),
  toListCase("an unknown show", { query: { show: "active" } }),
  toListCase("an unknown balance", { query: { balance: "none" } }),
  toListCase("an unknown aging", { query: { aging: "30" } }),
  toListCase("a riderId that is not a uuid", { query: { riderId: "rider" } }),
  toListCase("a riderId one character too long", { query: { riderId: `${RIDER_ID}0` } }),

  ...OTHER_WORKSPACES.map(({ name, actor }) => toListCase(name, { setup: DIRECTORY, actor })),
];

const toOtherPermissionsCase = (fn: string, args: TJsonObject, allowed: readonly string[]) =>
  toCase(`every permission that does not open ${fn}`, args, {
    setup: [
      ...toRoleStatements({ id: OTHER_ROLE_ID, name: "Others" }),
      `insert into public.role_permissions (role_id, permission)
        with recursive opening (code) as (
          select p.code from public.permissions p where p.code in (${allowed.map((code) => `'${code}'`).join(", ")})
          union
          select p.code from public.permissions p join opening o on p.implies = o.code
        )
        select '${OTHER_ROLE_ID}', p.code from public.permissions p where p.code not in (select o.code from opening o)`,
      toAssignStatement({ employeeId: WASHER_ID, roleId: OTHER_ROLE_ID }),
    ],
    actor: { actorId: WASHER_ID, workspace: "owner" },
  });

const LIST_PERMISSIONS = ["sales.customers_view", "sales.counter", "receivables.collect", "trips.drive", "reports.view"];
const GET_PERMISSIONS = ["sales.customers_view", "sales.counter", "receivables.view", "receivables.collect", "trips.drive"];

const FULL_CUSTOMER = [
  CLEAR_CUSTOMERS,
  toCustomerStatement({ n: 1, riderId: RIDER_ID, interval: 3, isCreditEnabled: true, isDepositWaived: true }),
  toCustomerStatement({ n: 2, status: "pending" }),
  toDeliveryStatement({ n: 1, customer: 1, at: DAYS_AGO_14, amount: 4000 }),
  toDeliveryStatement({ n: 2, customer: 2, at: DAYS_AGO_1, amount: 60 }),
  toSaleStatement({ n: 1, customer: 1, at: DAYS_AGO_6, amount: 500 }),
  toSaleStatement({ n: 2, customer: 2, at: DAYS_AGO_6, amount: 70 }),
  toAdjustmentStatement({ n: 1, customer: 1, at: DAYS_AGO_6, amount: 30 }),
  toAdjustmentStatement({ n: 2, customer: 2, at: DAYS_AGO_6, amount: 80 }),
  toPaymentStatement({ n: 1, customer: 1, at: DAYS_AGO_1, amount: 100 }),
  toPaymentStatement({ n: 2, customer: 2, at: DAYS_AGO_1, amount: 10 }),
  toDepositStatement({ n: 1, customer: 1, amount: 5000, kind: "collected" }),
  toDepositStatement({ n: 2, customer: 2, amount: 90, kind: "collected" }),
  toMovementStatement({ n: 1, customer: 1, qty: 5 }),
  toMovementStatement({ n: 2, customer: 2, qty: 9, code: "slim" }),
  ...toCoverageStatements({ n: 1, customer: 1, from: "2026-06-14", until: "2026-06-16" }),
];

const GET_CASES = [
  toGetCase("a customer with a rider, money, containers and coverage", { setup: FULL_CUSTOMER }),
  toGetCase("a pending customer without a rider", { id: toCustomerId(2), setup: FULL_CUSTOMER }),
  toGetCase("a customer without any rows", { setup: [CLEAR_CUSTOMERS, ...toCustomers(1)] }),
  toGetCase("a rider reads a customer of another rider", { setup: FULL_CUSTOMER, actor: { actorId: SECOND_RIDER_ID, workspace: "rider" } }),
  toGetCase("a rider reads a customer without a rider", { id: toCustomerId(2), setup: FULL_CUSTOMER, actor: AS_RIDER }),
  toGetCase("a partly paid customer", { id: toCustomerId(3), setup: PARTLY_PAID }),
  toGetCase("a customer who paid more than owed", { id: toCustomerId(2), setup: EARLY_AND_OVER_PAID }),
  toGetCase("the second of two customers with charges at the same time", { id: toCustomerId(2), setup: SAME_TIME_CUSTOMERS }),
  toGetCase("a charge just before midnight in Manila", { setup: toAgingSetup(MIDNIGHT_TIMES) }),
  toGetCase("an overdue customer", { setup: DUE_DAYS }),
  toGetCase("a customer due tomorrow", { id: toCustomerId(3), setup: DUE_DAYS }),
  toGetCase("the earlier coverage of two", { id: toCustomerId(4), setup: COVERAGES }),
  toGetCase("a third container code on neither side", { id: toCustomerId(4), setup: CONTAINERS }),
  toGetCase("a movement with a customer on both sides", { id: toCustomerId(5), setup: CONTAINERS }),
  toGetCase("the limit from a setting that starts exactly now", {
    setup: toLimitSetup(toLimitStatement(1000, SETUP_TIME), toLimitStatement(2000, NOW)),
  }),
  toGetCase("a limit of zero over the setting", { id: toCustomerId(2), setup: toLimitSetup(toLimitStatement(2000, SETUP_TIME)) }),
  toGetCase("an unknown customer", { id: toCustomerId(999) }),
  toGetCase("a known id in capitals", { id: toCustomerId(1).toUpperCase(), setup: FULL_CUSTOMER }),
  toGetCase("an unknown id in capitals", { id: toCustomerId(999).toUpperCase() }),
  toGetCase("a null id", { id: null }),
  toGetCase("a number as the id", { id: 5 }),
  toGetCase("an empty id", { id: "" }),
  toGetCase("an id of only spaces", { id: "   " }),
  toGetCase("an id that is not a uuid", { id: "customer" }),
  toGetCase("an id one character too long", { id: `${toCustomerId(1)}0` }),
  ...OTHER_WORKSPACES.map(({ name, actor }) => toGetCase(name, { setup: FULL_CUSTOMER, actor })),
];

export const customerCases: TCasesByFunction = {
  list_customers: {
    ...rpcContract.list_customers,
    cases: [...LIST_CASES, toOtherPermissionsCase("list_customers", {}, LIST_PERMISSIONS)],
    races: [],
  },
  get_customer: {
    ...rpcContract.get_customer,
    cases: [...GET_CASES, toOtherPermissionsCase("get_customer", { id: toCustomerId(1) }, GET_PERMISSIONS)],
    races: [],
  },
};
