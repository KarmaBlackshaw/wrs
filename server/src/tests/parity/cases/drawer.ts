import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_DRAWER } from "./support/clearDrawer.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toExpenseCategoryStatement } from "./support/toExpenseCategoryStatement.ts";
import { toExpenseStatement } from "./support/toExpenseStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toSqlText } from "./support/toSqlText.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER };

const DRAWER_NOW = "2026-06-15T04:00:00.000Z";
const MAX_INT = 2_147_483_647;
const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };
const ANY_UUID = "00000000-0000-4000-b400-000000000001";

const SHELF = [...CLEAR_DRAWER, toExpenseCategoryStatement({ n: 1 })];

const toRowId = (group: number, n: number) => `00000000-0000-4000-b4${group}0-${String(n).padStart(12, "0")}`;

type TSaleRow = { n: number; session: number; amount: number; type?: "cash" | "e_wallet" | "credit"; voidedAt?: string };

const toSaleStatement = ({ n, session, amount, type = "cash", voidedAt }: TSaleRow) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, amount, payment_type, voided_at)
    values ('${toRowId(1, n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${toDrawerSessionId(session)}', ${amount}, '${type}', ${toSqlText(voidedAt)})`;

type TDepositRow = {
  n: number;
  session: number;
  amount: number;
  kind?: "collected" | "refunded" | "forfeited" | "waived";
  method?: "cash" | "e_wallet" | null;
};

const toDepositStatement = ({ n, session, amount, kind = "collected", method = "cash" }: TDepositRow) =>
  `insert into public.deposit_entries (id, created_at, updated_at, customer_id, container_type, qty, amount, kind, created_by, method, drawer_session_id)
    values ('${toRowId(2, n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${ANY_UUID}', 'slim', 1, ${amount}, '${kind}', '${OWNER_ID}',
      ${method === null ? "null" : `'${method}'`}, '${toDrawerSessionId(session)}')`;

type TPaymentRow = { n: number; session: number; amount: number; method?: "cash" | "e_wallet"; voidedAt?: string };

const toPaymentStatement = ({ n, session, amount, method = "cash", voidedAt }: TPaymentRow) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, drawer_session_id, method, voided_at)
    values ('${toRowId(3, n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${ANY_UUID}', ${amount}, '${CASHIER_ID}', 'drawer', '${toDrawerSessionId(session)}',
      '${method}', ${toSqlText(voidedAt)})`;

type TTripRow = { n: number; session: number; remitted: number | null; status?: "open" | "returning" | "returned" | "reconciled" };

const toTripStatement = ({ n, session, remitted, status = "reconciled" }: TTripRow) =>
  `insert into public.trips (id, created_at, updated_at, rider_id, created_by, status, loaded_at, cash_remitted, received_drawer_session_id)
    values ('${toRowId(4, n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${RIDER_ID}', '${OWNER_ID}', '${status}', '${SETUP_TIME}', ${remitted ?? "null"},
      '${toDrawerSessionId(session)}')`;

type TVoidRefundRow = { n: number; session: number; amount: number; method?: "cash" | "e_wallet" };

const toVoidRefundStatement = ({ n, session, amount, method = "cash" }: TVoidRefundRow) =>
  `insert into public.void_refunds (id, created_at, updated_at, void_id, amount, method, drawer_session_id, created_by)
    values ('${toRowId(5, n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${ANY_UUID}', ${amount}, '${method}', '${toDrawerSessionId(session)}', '${OWNER_ID}')`;

type TParts = {
  walkIns?: readonly number[];
  deposits?: readonly number[];
  payments?: readonly number[];
  remittances?: readonly number[];
  expenses?: readonly number[];
  depositRefunds?: readonly number[];
  voidRefunds?: readonly number[];
};

const toPartRows = (
  session: number,
  { walkIns = [], deposits = [], payments = [], remittances = [], expenses = [], depositRefunds = [], voidRefunds = [] }: TParts
) => {
  const toN = (index: number) => session * 100 + index;

  return [
    ...walkIns.map((amount, index) => toSaleStatement({ n: toN(index), session, amount })),
    ...deposits.map((amount, index) => toDepositStatement({ n: toN(index), session, amount })),
    ...payments.map((amount, index) => toPaymentStatement({ n: toN(index), session, amount })),
    ...remittances.map((remitted, index) => toTripStatement({ n: toN(index), session, remitted })),
    ...expenses.map((amount, index) => toExpenseStatement({ n: toN(index), session, source: "drawer", amount, paidBy: CASHIER_ID })),
    ...depositRefunds.map((amount, index) => toDepositStatement({ n: toN(index + 50), session, amount, kind: "refunded" })),
    ...voidRefunds.map((amount, index) => toVoidRefundStatement({ n: toN(index), session, amount })),
  ];
};

const EVERY_PART: TParts = {
  walkIns: [2_000_000],
  deposits: [300_000],
  payments: [40_000],
  remittances: [5000],
  expenses: [600],
  depositRefunds: [70],
  voidRefunds: [8],
};

const EXPECTED = 12_344_322;
const OPEN_SESSION = toDrawerSessionStatement({ n: 1, openingCash: 10_000_000 });
const ALL_PARTS = [OPEN_SESSION, ...toPartRows(1, EVERY_PART)];

const OTHER_SESSIONS = [
  toDrawerSessionStatement({ n: 2, openingCash: 111, openedAt: "2025-12-31T00:00:00Z", closedAt: SETUP_TIME }),
  toDrawerSessionStatement({ n: 3, openingCash: 222, cashierId: WASHER_ID }),
  ...toPartRows(2, {
    walkIns: [1_000_001],
    deposits: [100_001],
    payments: [10_001],
    remittances: [1001],
    expenses: [101],
    depositRefunds: [11],
    voidRefunds: [2],
  }),
  ...toPartRows(3, {
    walkIns: [3_000_003],
    deposits: [200_003],
    payments: [20_003],
    remittances: [2003],
    expenses: [203],
    depositRefunds: [23],
    voidRefunds: [3],
  }),
];

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_CASHIER }: TCaseOptions = {}) => ({
  name,
  args,
  setup: [...SHELF, ...setup],
  now: DRAWER_NOW,
  ...actor,
});

const toCurrentCase = (name: string, setup: readonly string[], actor = AS_CASHIER) => toCase(name, {}, { setup, actor });

const NEIGHBOURS: readonly { name: string; rows: readonly string[] }[] = [
  {
    name: "sales that are not cash or are voided",
    rows: [
      toSaleStatement({ n: 901, session: 1, amount: 111, type: "e_wallet" }),
      toSaleStatement({ n: 902, session: 1, amount: 111, type: "credit" }),
      toSaleStatement({ n: 903, session: 1, amount: 111, voidedAt: SETUP_TIME }),
    ],
  },
  {
    name: "deposits that are not cash collections",
    rows: [
      toDepositStatement({ n: 901, session: 1, amount: 111, method: "e_wallet" }),
      toDepositStatement({ n: 902, session: 1, amount: 111, kind: "forfeited" }),
      toDepositStatement({ n: 903, session: 1, amount: 111, kind: "waived" }),
      toDepositStatement({ n: 904, session: 1, amount: 111, method: null }),
    ],
  },
  {
    name: "payments that are not cash or are voided",
    rows: [
      toPaymentStatement({ n: 901, session: 1, amount: 111, method: "e_wallet" }),
      toPaymentStatement({ n: 902, session: 1, amount: 111, voidedAt: SETUP_TIME }),
    ],
  },
  {
    name: "expenses that are deleted or paid by the owner",
    rows: [
      toExpenseStatement({ n: 901, session: 1, source: "drawer", amount: 111, deletedAt: SETUP_TIME }),
      toExpenseStatement({ n: 902, session: 1, source: "owner", amount: 111 }),
    ],
  },
  { name: "a deposit refund by e-wallet", rows: [toDepositStatement({ n: 905, session: 1, amount: 111, kind: "refunded", method: "e_wallet" })] },
  { name: "a void refund by e-wallet", rows: [toVoidRefundStatement({ n: 901, session: 1, amount: 111, method: "e_wallet" })] },
];

const TWO_ROWS = [
  OPEN_SESSION,
  ...toPartRows(1, {
    walkIns: [1_200_000, 800_000],
    deposits: [200_000, 100_000],
    payments: [30_000, 10_000],
    expenses: [400, 200],
    depositRefunds: [50, 20],
    voidRefunds: [5, 3],
  }),
  toTripStatement({ n: 801, session: 1, remitted: 3000, status: "returning" }),
  toTripStatement({ n: 802, session: 1, remitted: 2000, status: "open" }),
];

const toDrawerExpense = (n: number, createdAt: string, date = "2026-06-10") =>
  toExpenseStatement({ n, session: 1, source: "drawer", amount: n, createdAt, date, paidBy: CASHIER_ID });

const NEGATIVE = [toDrawerSessionStatement({ n: 1, openingCash: 100 }), ...toPartRows(1, { expenses: [60], depositRefunds: [300], voidRefunds: [40] })];

const ABOVE_INT = [toDrawerSessionStatement({ n: 1 }), ...toPartRows(1, { walkIns: [2_000_000_000, 2_000_000_000] })];

const toHolderSetup = (code: string, setup: readonly string[] = []) => [...toHolderStatements([code]), ...setup];

const toHolderActor = (workspace: string) => ({ actorId: WASHER_ID, workspace });

const HOLDER_SESSION = toDrawerSessionStatement({ n: 1, cashierId: WASHER_ID, openingCash: 500 });

const HOLDERS = [
  { code: "sales.counter", workspace: "cashier" },
  { code: "sales.view", workspace: "owner" },
];

const toHolderCases = (args: TJsonObject, setup: readonly string[] = []) =>
  HOLDERS.map(({ code, workspace }) => toCase(`an employee with only ${code}`, args, { setup: toHolderSetup(code, setup), actor: toHolderActor(workspace) }));

const CURRENT_CASES = [
  toCurrentCase("every part of the drawer", ALL_PARTS),
  ...NEIGHBOURS.map(({ name, rows }) => toCurrentCase(name, [...ALL_PARTS, ...rows])),
  toCurrentCase("a trip that has remitted nothing", [OPEN_SESSION, toTripStatement({ n: 1, session: 1, remitted: null })]),
  toCurrentCase("the parts of other sessions", [...ALL_PARTS, ...OTHER_SESSIONS]),
  toCurrentCase("two rows in every part", TWO_ROWS),
  toCurrentCase("cash sales above the integer limit", ABOVE_INT),
  toCurrentCase("an opening cash at the limit and one sale", [toDrawerSessionStatement({ n: 1, openingCash: MAX_INT }), ...toPartRows(1, { walkIns: [1] })]),
  toCurrentCase("refunds above the cash in the drawer", NEGATIVE),
  toCurrentCase("a drawer with nothing in it", [toDrawerSessionStatement({ n: 1 })]),
  toCurrentCase("no drawer at all", []),
  toCurrentCase("only a closed drawer", [toDrawerSessionStatement({ n: 1, closedAt: SETUP_TIME })]),
  toCurrentCase("only the open drawer of another cashier", [toDrawerSessionStatement({ n: 1, cashierId: WASHER_ID })]),
  toCurrentCase("expenses created at one instant", [OPEN_SESSION, ...[2, 4, 1, 3].map((n) => toDrawerExpense(n, SETUP_TIME))]),
  toCurrentCase("expenses whose date disagrees with their creation", [
    OPEN_SESSION,
    toDrawerExpense(1, "2026-06-02T00:00:00.000Z", "2026-06-01"),
    toDrawerExpense(2, "2026-06-01T00:00:00.000Z", "2026-06-09"),
    toDrawerExpense(3, "2026-06-03T00:00:00.000Z", "2026-05-01"),
  ]),
  toCurrentCase("the drawer of a person with two workspaces", [toDrawerSessionStatement({ n: 1, cashierId: MULTI_ID })], {
    actorId: MULTI_ID,
    workspace: "rider",
  }),
  ...toHolderCases({}, [HOLDER_SESSION]),
];

const BAD_AMOUNTS: readonly { name: string; value: TJson }[] = [
  { name: "a null amount", value: null },
  { name: "a text amount", value: "5" },
  { name: "a negative amount", value: -1 },
  { name: "an amount of zero", value: 0 },
  { name: "a fraction as amount", value: 1.5 },
  { name: "an amount at the limit", value: MAX_INT },
  { name: "an amount above the limit", value: MAX_INT + 1 },
];

const BAD_BODIES: readonly { name: string; body: TJson }[] = [
  { name: "an empty body", body: {} },
  { name: "a null body", body: null },
  { name: "a list as the body", body: [] },
  { name: "a text as the body", body: "500" },
];

const toAmountCases = (field: string, setup: readonly string[]) => [
  ...BAD_AMOUNTS.map(({ name, value }) => toCase(name, { body: { [field]: value } }, { setup })),
  ...BAD_BODIES.map(({ name, body }) => toCase(name, { body }, { setup })),
];

const toOpenCase = (name: string, openingCash: number, setup: readonly string[] = [], actor = AS_CASHIER) =>
  toCase(name, { body: { openingCash } }, { setup, actor });

const OPEN_CASES = [
  toOpenCase("a first drawer", 50_000),
  toOpenCase("a drawer is already open", 50_000, [OPEN_SESSION]),
  toOpenCase("after a closed drawer", 50_000, [toDrawerSessionStatement({ n: 1, closedAt: SETUP_TIME })]),
  toOpenCase("while another cashier has one open", 50_000, [toDrawerSessionStatement({ n: 1, cashierId: WASHER_ID })]),
  ...toAmountCases("openingCash", []),
  toCase("a bad amount with a drawer already open", { body: { openingCash: -1 } }, { setup: [OPEN_SESSION] }),
  toOpenCase("a person with two workspaces opens from the rider one", 700, [], { actorId: MULTI_ID, workspace: "rider" }),
  ...toHolderCases({ body: { openingCash: 500 } }),
];

const toCloseCase = (name: string, countedCash: number, setup: readonly string[] = ALL_PARTS, actor = AS_CASHIER) =>
  toCase(name, { body: { countedCash } }, { setup, actor });

const CLOSE_CASES = [
  toCloseCase("one centavo short", EXPECTED - 1),
  toCloseCase("exact", EXPECTED),
  toCloseCase("one centavo over", EXPECTED + 1),
  toCloseCase("nothing counted", 0),
  toCloseCase("nothing counted against a negative expected cash", 0, NEGATIVE),
  toCloseCase("no drawer at all", 500, []),
  toCloseCase("only a closed drawer", 500, [toDrawerSessionStatement({ n: 1, closedAt: SETUP_TIME })]),
  toCloseCase("only the open drawer of another cashier", 500, [toDrawerSessionStatement({ n: 1, cashierId: WASHER_ID })]),
  toCloseCase("short while other drawers exist", EXPECTED - 7, [...ALL_PARTS, ...OTHER_SESSIONS]),
  ...toAmountCases("countedCash", [OPEN_SESSION]),
  toCase("a bad amount with no drawer open", { body: { countedCash: -1 } }),
  toCloseCase("a person with two workspaces closes from the rider one", 1, [toDrawerSessionStatement({ n: 1, cashierId: MULTI_ID, openingCash: 9 })], {
    actorId: MULTI_ID,
    workspace: "rider",
  }),
  ...toHolderCases({ body: { countedCash: 400 } }, [HOLDER_SESSION]),
];

const STORED_AND_LIVE = [
  toDrawerSessionStatement({
    n: 1,
    openingCash: 10_000_000,
    openedAt: "2026-06-01T00:00:00Z",
    closedAt: "2026-06-01T09:00:00Z",
    countedCash: 900,
    expectedCash: 999,
    variance: -99,
  }),
  ...toPartRows(1, EVERY_PART),
  toDrawerSessionStatement({ n: 2, openingCash: 20, openedAt: "2026-06-02T00:00:00Z" }),
  ...toPartRows(2, { walkIns: [7] }),
  toDrawerSessionStatement({ n: 3, openingCash: 30, openedAt: "2026-06-03T00:00:00Z", closedAt: "2026-06-03T09:00:00Z" }),
  ...toPartRows(3, { payments: [9] }),
  toDrawerSessionStatement({ n: 4, openingCash: 40, openedAt: "2026-06-04T00:00:00Z", cashierId: WASHER_ID, expectedCash: 555 }),
];

const DAY_EDGES = [
  toDrawerSessionStatement({ n: 1, openedAt: "2026-06-15T15:59:59.999Z", closedAt: "2026-06-15T15:59:59.999Z" }),
  toDrawerSessionStatement({ n: 2, openedAt: "2026-06-15T16:00:00.000Z" }),
];

const TIED = [2, 4, 1, 3].map((n) => toDrawerSessionStatement({ n, openingCash: n, closedAt: SETUP_TIME }));

const TWO_CASHIERS = [
  toDrawerSessionStatement({ n: 1, openedAt: "2026-06-01T00:00:00Z" }),
  toDrawerSessionStatement({ n: 2, openedAt: "2026-06-02T00:00:00Z", cashierId: WASHER_ID }),
  toDrawerSessionStatement({ n: 3, openedAt: "2026-06-03T00:00:00Z", closedAt: "2026-06-03T01:00:00Z" }),
];

const toListCase = (name: string, query: TJson, setup: readonly string[] = TWO_CASHIERS) => toCase(name, { query }, { setup, actor: AS_OWNER });

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...SHELF, ...TWO_CASHIERS] })),
  toListCase("every session, newest first", {}),
  toListCase("no sessions", {}, []),
  toListCase("stored and live expected cash", {}, STORED_AND_LIVE),
  toListCase("an expected cash above the integer limit", {}, ABOVE_INT),
  toListCase("the first Manila day", { from: "2026-06-15", to: "2026-06-15" }, DAY_EDGES),
  toListCase("the second Manila day", { from: "2026-06-16", to: "2026-06-16" }, DAY_EDGES),
  toListCase("both Manila days", { from: "2026-06-15", to: "2026-06-16" }, DAY_EDGES),
  toListCase("from the second day on", { from: "2026-06-16" }, DAY_EDGES),
  toListCase("up to the first day", { to: "2026-06-15" }, DAY_EDGES),
  toListCase("from after to", { from: "2026-06-16", to: "2026-06-15" }, DAY_EDGES),
  toListCase("a from that is no day", { from: "2026-02-30" }),
  toListCase("a to that is no day", { to: "2026-02-30" }),
  toListCase("a from in the year zero", { from: "0000-01-01" }),
  toListCase("a to that is no date", { to: "June" }),
  toListCase("empty from and to", { from: "", to: "" }),
  toListCase("null from and to", { from: null, to: null }),
  toListCase("sessions opened at one instant", {}, TIED),
  toListCase("the second page of sessions opened at one instant", { page: 2, pageSize: 1 }, TIED),
  toListCase("the last page of sessions opened at one instant", { page: 2, pageSize: 3 }, TIED),
  toListCase("the sessions of one cashier", { cashierId: CASHIER_ID }),
  toListCase("a page of the sessions of one cashier", { cashierId: CASHIER_ID, page: 2, pageSize: 1 }),
  toListCase("the sessions of another cashier", { cashierId: WASHER_ID }),
  toListCase("a known cashier id in capitals", { cashierId: CASHIER_ID.toUpperCase() }),
  toListCase("an unknown cashier", { cashierId: toDrawerSessionId(999) }),
  toListCase("an empty cashier id", { cashierId: "" }),
  toListCase("a null cashier id", { cashierId: null }),
  toListCase("a cashier id that is not an id", { cashierId: "cashier" }),
  toListCase("a number as cashier id", { cashierId: 5 }),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toListCase("a bad from and cashier id", { from: "June", cashierId: "cashier" }),
  toListCase("a bad to and cashier id", { to: "June", cashierId: "cashier" }),
  toListCase("a bad from and to", { from: "June", to: "July" }),
  toListCase("a bad q and from", { q: "a".repeat(101), from: "June" }),
  toListCase("a bad page and from", { page: 0, from: "June" }),
  toListCase("a bad pageSize and to", { pageSize: 0, to: "June" }),
  ...HOLDERS.map(({ code, workspace }) =>
    toCase(`an employee with only ${code}`, {}, { setup: toHolderSetup(code, TWO_CASHIERS), actor: toHolderActor(workspace) })
  ),
];

const toCashierCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: DRAWER_NOW, ...AS_CASHIER });

const toOpenCall = (openingCash: number) => toCashierCall("open_drawer", { body: { openingCash } });

const toCloseCall = (countedCash: number) => toCashierCall("close_drawer", { body: { countedCash } });

export const drawerCases: TCasesByFunction = {
  open_drawer: {
    ...rpcContract.open_drawer,
    cases: OPEN_CASES,
    races: [{ name: "two opens by one cashier", setup: SHELF, first: toOpenCall(100), second: toOpenCall(200) }],
  },
  close_drawer: {
    ...rpcContract.close_drawer,
    cases: CLOSE_CASES,
    races: [{ name: "two closes of one drawer", setup: [...SHELF, ...ALL_PARTS], first: toCloseCall(EXPECTED - 1), second: toCloseCall(EXPECTED - 2) }],
  },
  get_current_drawer: {
    ...rpcContract.get_current_drawer,
    cases: CURRENT_CASES,
    races: [],
  },
  list_drawer_sessions: {
    ...rpcContract.list_drawer_sessions,
    cases: LIST_CASES,
    races: [],
  },
};
