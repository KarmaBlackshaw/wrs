import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRace, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_DRAWER } from "./support/clearDrawer.ts";
import { CLEAR_STOCK } from "./support/clearStock.ts";
import { CASHIER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toConsumableId } from "./support/toConsumableId.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toExpenseCategoryId } from "./support/toExpenseCategoryId.ts";
import { toExpenseCategoryStatement } from "./support/toExpenseCategoryStatement.ts";
import { toExpenseId } from "./support/toExpenseId.ts";
import { toExpenseStatement } from "./support/toExpenseStatement.ts";
import { toFileRowStatement } from "./support/toFileRowStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toReceiptFileId } from "./support/toReceiptFileId.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor; now?: string };

const NOW = "2026-06-15T04:00:00.000Z";
const BEFORE_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MIDNIGHT = "2026-06-15T16:00:00.000Z";
const CLOSED_AT = "2026-06-14T10:00:00.000Z";
const EMOJI = "\u{1f600}";
const MAX_MONEY = 2147483647;

const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };

const CATEGORY_ID = toExpenseCategoryId(1);
const OTHER_CATEGORY_ID = toExpenseCategoryId(2);
const UNKNOWN_CATEGORY_ID = toExpenseCategoryId(999);
const CONSUMABLE_ID = toConsumableId(1);
const OTHER_CONSUMABLE_ID = toConsumableId(2);
const UNKNOWN_CONSUMABLE_ID = toConsumableId(999);
const FILE_ID = toReceiptFileId(1);
const OTHER_FILE_ID = toReceiptFileId(2);
const UNKNOWN_FILE_ID = toReceiptFileId(999);
const EXPENSE_ID = toExpenseId(1);
const UNKNOWN_EXPENSE_ID = toExpenseId(999);

const SHELF = [
  ...CLEAR_DRAWER,
  ...CLEAR_STOCK,
  "delete from public.expense_categories",
  toExpenseCategoryStatement({ n: 1, name: "Supplies" }),
  toExpenseCategoryStatement({ n: 2, name: "Retired", isActive: false }),
  toConsumableStatement({ n: 1, name: "Cap" }),
  toConsumableStatement({ n: 2, name: "Seal" }),
  toFileRowStatement({ id: FILE_ID }),
  toFileRowStatement({ id: OTHER_FILE_ID }),
];

const OPEN = toDrawerSessionStatement({ n: 1, openingCash: 100_000 });
const CLOSED = toDrawerSessionStatement({ n: 1, openingCash: 100_000, closedAt: CLOSED_AT, countedCash: 99_000, expectedCash: 99_500, variance: -500 });

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup: [...SHELF, ...setup],
  now,
  ...actor,
});

const REQUIRED = { categoryId: CATEGORY_ID, amount: 250 };
const RESTOCK = { ...REQUIRED, consumableId: CONSUMABLE_ID, qty: 3 };
const FULL = { ...RESTOCK, note: "  ice and caps  ", receiptFileId: FILE_ID };

const toCreateCase = (name: string, body: TJson, options: TCaseOptions = {}) => toCase(name, { body }, options);

const toDrawerCreateCase = (name: string, body: TJson, setup: readonly string[] = [OPEN]) => toCreateCase(name, body, { setup, actor: AS_CASHIER });

const WORKSPACE_PERMISSIONS = [
  { workspace: "cashier", code: "sales.counter" },
  { workspace: "owner", code: "inventory.view" },
];

const EXPENSE_GRANTS = [
  { name: "only expenses.record", codes: ["expenses.record"] },
  { name: "only expenses.manage", codes: ["expenses.manage"] },
  { name: "expenses.record and expenses.manage", codes: ["expenses.record", "expenses.manage"] },
  { name: "no expense permission", codes: [] },
];

const PERMISSION_CASES = WORKSPACE_PERMISSIONS.flatMap(({ workspace, code }) =>
  EXPENSE_GRANTS.map(({ name, codes }) =>
    toCreateCase(`the ${workspace} workspace with ${name}`, REQUIRED, {
      setup: [...toHolderStatements([...codes, code]), toDrawerSessionStatement({ n: 3, cashierId: WASHER_ID })],
      actor: { actorId: WASHER_ID, workspace },
    })
  )
);

const toRecorderCase = (name: string, body: TJson) =>
  toCreateCase(name, body, {
    setup: toHolderStatements(["expenses.record", "inventory.view"]),
    actor: { actorId: WASHER_ID, workspace: "owner" },
  });

const BODY_CHANGES: readonly { name: string; changes: TJsonObject }[] = [
  { name: "an amount of zero", changes: { amount: 0 } },
  { name: "the highest amount", changes: { amount: MAX_MONEY } },
  { name: "an amount above the highest", changes: { amount: MAX_MONEY + 1 } },
  { name: "an amount with a fraction", changes: { amount: 1.5 } },
  { name: "a text as amount", changes: { amount: "5" } },
  { name: "a null amount", changes: { amount: null } },
  { name: "a null category", changes: { categoryId: null } },
  { name: "a category that is not an id", changes: { categoryId: "supplies" } },
  { name: "an inactive category", changes: { categoryId: OTHER_CATEGORY_ID } },
  { name: "a note of spaces", changes: { note: "   " } },
  { name: "a note of 255 characters with spaces around it", changes: { note: `  ${"n".repeat(255)}  ` } },
  { name: "a note of 255 emoji", changes: { note: EMOJI.repeat(255) } },
  { name: "a note of 256 characters", changes: { note: "n".repeat(256) } },
  { name: "a null note", changes: { note: null } },
  { name: "a null receipt", changes: { receiptFileId: null } },
  { name: "a receipt id in capitals", changes: { receiptFileId: FILE_ID.toUpperCase() } },
  { name: "a consumable without a quantity", changes: { consumableId: CONSUMABLE_ID } },
  { name: "a quantity without a consumable", changes: { qty: 1 } },
  { name: "a null consumable", changes: { consumableId: null } },
  { name: "a null quantity", changes: { consumableId: CONSUMABLE_ID, qty: null } },
  { name: "a text as quantity", changes: { consumableId: CONSUMABLE_ID, qty: "1" } },
  { name: "a quantity of zero", changes: { consumableId: CONSUMABLE_ID, qty: 0 } },
  { name: "a negative quantity", changes: { consumableId: CONSUMABLE_ID, qty: -1 } },
  { name: "a quantity that is stored as zero", changes: { consumableId: CONSUMABLE_ID, qty: 0.0001 } },
  { name: "a quantity of one and half a thousandth", changes: { consumableId: CONSUMABLE_ID, qty: 1.0005 } },
  { name: "the highest quantity", changes: { consumableId: CONSUMABLE_ID, qty: 9_999_999.999 } },
  { name: "a consumable id in capitals", changes: { consumableId: CONSUMABLE_ID.toUpperCase(), qty: 1 } },
  { name: "an unknown category", changes: { categoryId: UNKNOWN_CATEGORY_ID } },
  { name: "an unknown file", changes: { receiptFileId: UNKNOWN_FILE_ID } },
  { name: "an unknown consumable", changes: { consumableId: UNKNOWN_CONSUMABLE_ID, qty: 1 } },
  { name: "an unknown category and file", changes: { categoryId: UNKNOWN_CATEGORY_ID, receiptFileId: UNKNOWN_FILE_ID } },
  { name: "an unknown file and consumable", changes: { receiptFileId: UNKNOWN_FILE_ID, consumableId: UNKNOWN_CONSUMABLE_ID, qty: 1 } },
  { name: "an unknown category and consumable", changes: { categoryId: UNKNOWN_CATEGORY_ID, consumableId: UNKNOWN_CONSUMABLE_ID, qty: 1 } },
  { name: "a bad category and amount", changes: { categoryId: "x", amount: 0 } },
  { name: "a bad amount and note", changes: { amount: 0, note: "" } },
  { name: "a bad note and consumable", changes: { note: "", consumableId: "x" } },
  { name: "a bad consumable and quantity", changes: { consumableId: "x", qty: 0 } },
  { name: "a bad quantity and receipt", changes: { qty: 0, receiptFileId: "x" } },
  { name: "a bad receipt and half a pair", changes: { consumableId: CONSUMABLE_ID, receiptFileId: "x" } },
  { name: "a bad amount and half a pair", changes: { consumableId: CONSUMABLE_ID, amount: 0 } },
];

const CREATE_CASES = [
  toDrawerCreateCase("a cashier writes to the drawer", REQUIRED),
  toDrawerCreateCase("a cashier writes a full expense", FULL),
  toCreateCase("the owner writes an owner expense", FULL),
  toCreateCase("the owner with an open drawer still writes an owner expense", REQUIRED, {
    setup: [toDrawerSessionStatement({ n: 1, cashierId: OWNER_ID })],
  }),
  ...PERMISSION_CASES,
  toRecorderCase("outside the cashier workspace a bad body is refused for the permission", { amount: 0 }),
  toRecorderCase("outside the cashier workspace a text body is refused for the permission", "ice"),
  toDrawerCreateCase("a cashier with no drawer", REQUIRED, []),
  toDrawerCreateCase("a cashier with only a closed drawer", REQUIRED, [CLOSED]),
  toDrawerCreateCase("a cashier while another cashier has a drawer", REQUIRED, [toDrawerSessionStatement({ n: 1, cashierId: WASHER_ID })]),
  toDrawerCreateCase("a cashier with no drawer and an unknown category", { ...REQUIRED, categoryId: UNKNOWN_CATEGORY_ID }, []),
  toDrawerCreateCase("a cashier with no drawer and a bad body", { ...REQUIRED, amount: 0 }, []),
  ...BODY_CHANGES.map(({ name, changes }) => toCreateCase(name, { ...REQUIRED, ...changes })),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "ice"),
  toCreateCase("a null body", null),
  toCreateCase("the owner just before midnight in Manila", RESTOCK, { now: BEFORE_MIDNIGHT }),
  toCreateCase("the owner at midnight in Manila", RESTOCK, { now: MIDNIGHT }),
];

const STORED = {
  n: 1,
  amount: 500,
  date: "2026-06-01",
  paidBy: CASHIER_ID,
  source: "drawer",
  session: 1,
  consumable: 1,
  qty: 1,
  note: "ice",
} as const;

type TStoredChanges = Partial<Parameters<typeof toExpenseStatement>[0]>;

const toStored = (changes: TStoredChanges = {}) => toExpenseStatement({ ...STORED, ...changes });

const NO_PAIR: TStoredChanges = { consumable: undefined, qty: undefined };
const AS_OWNER_EXPENSE: TStoredChanges = { source: "owner", session: undefined };

const toUpdateCase = (name: string, body: TJson, { changes, session = OPEN }: { changes?: TStoredChanges; session?: string } = {}) =>
  toCase(name, { id: EXPENSE_ID, body }, { setup: [session, toStored(changes)] });

const toClosedCase = (name: string, body: TJson, changes?: TStoredChanges) => toUpdateCase(name, body, { changes, session: CLOSED });

const EVERY_FIELD = {
  categoryId: OTHER_CATEGORY_ID,
  amount: 900,
  note: "  changed  ",
  consumableId: OTHER_CONSUMABLE_ID,
  qty: 2.5,
  receiptFileId: OTHER_FILE_ID,
};

const toLookupCase = (name: string, id: string | null, body: TJson, changes?: TStoredChanges) =>
  toCase(name, { id, body }, { setup: [OPEN, toStored(changes)] });

const DELETED: TStoredChanges = { deletedAt: CLOSED_AT };

const UPDATE_CASES = [
  toUpdateCase("every field", EVERY_FIELD),
  toUpdateCase("every field of an owner expense", EVERY_FIELD, { changes: AS_OWNER_EXPENSE }),
  toUpdateCase("only the quantity", { qty: 4 }),
  toUpdateCase("only the consumable", { consumableId: OTHER_CONSUMABLE_ID }),
  toUpdateCase("the consumable and the quantity", { consumableId: OTHER_CONSUMABLE_ID, qty: 4 }),
  toUpdateCase("a pair added to an expense with none", { consumableId: CONSUMABLE_ID, qty: 4 }, { changes: NO_PAIR }),
  toUpdateCase("the same quantity", { qty: 1 }),
  toUpdateCase("the same consumable in capitals", { consumableId: CONSUMABLE_ID.toUpperCase() }),
  toUpdateCase("a quantity that rounds to the stored one", { qty: 1.0004 }),
  toUpdateCase("a quantity that is stored as zero", { qty: 0.0001 }),
  toUpdateCase("a stored quantity of zero changed", { qty: 2 }, { changes: { qty: 0 } }),
  toUpdateCase("a null consumable", { consumableId: null }),
  toUpdateCase("a null quantity", { qty: null }),
  toUpdateCase("a null amount", { amount: null }),
  toUpdateCase("a null category", { categoryId: null }),
  toUpdateCase("only a consumable on an expense with none", { consumableId: CONSUMABLE_ID }, { changes: NO_PAIR }),
  toUpdateCase("only a quantity on an expense with none", { qty: 2 }, { changes: NO_PAIR }),
  toUpdateCase("a note on a stored consumable without a quantity", { note: "later" }, { changes: { qty: undefined } }),
  toUpdateCase("nothing on a stored consumable without a quantity", {}, { changes: { qty: undefined } }),
  toUpdateCase("a note on a stored quantity without a consumable", { note: "later" }, { changes: { consumable: undefined } }),
  toUpdateCase("the missing quantity of a stored half pair", { qty: 2 }, { changes: { qty: undefined } }),
  toUpdateCase("an unknown consumable", { consumableId: UNKNOWN_CONSUMABLE_ID }),
  toUpdateCase("an unknown category", { categoryId: UNKNOWN_CATEGORY_ID }),
  toUpdateCase("an unknown file", { receiptFileId: UNKNOWN_FILE_ID }),
  toUpdateCase("half a pair and an unknown category", { qty: 2, categoryId: UNKNOWN_CATEGORY_ID }, { changes: NO_PAIR }),
  toUpdateCase("an unknown category and file", { categoryId: UNKNOWN_CATEGORY_ID, receiptFileId: UNKNOWN_FILE_ID }),
  toUpdateCase("an unknown file and consumable", { receiptFileId: UNKNOWN_FILE_ID, consumableId: UNKNOWN_CONSUMABLE_ID }),
  toClosedCase("a closed drawer and half a pair", { qty: 2 }, NO_PAIR),
  toClosedCase("a closed drawer and a new amount", { amount: 501 }),
  toClosedCase("a closed drawer and a new quantity", { qty: 2 }),
  toClosedCase("a closed drawer and a quantity that rounds to the stored one", { qty: 1.0004 }),
  toClosedCase("a closed drawer and a new consumable", { consumableId: OTHER_CONSUMABLE_ID }),
  toClosedCase("a closed drawer and the same amount, consumable and quantity", {
    amount: 500,
    consumableId: CONSUMABLE_ID.toUpperCase(),
    qty: 1,
  }),
  toClosedCase("a closed drawer and a new category, note and receipt", {
    categoryId: OTHER_CATEGORY_ID,
    note: "later",
    receiptFileId: FILE_ID,
  }),
  toClosedCase("an owner expense while a drawer is closed", { amount: 900, qty: 2 }, AS_OWNER_EXPENSE),
  toUpdateCase("a new amount for a drawer expense with no session", { amount: 900 }, { changes: { session: undefined } }),
  toUpdateCase("a new amount for a drawer expense with an unknown session", { amount: 900 }, { changes: { session: 999 } }),
  toUpdateCase("a note for a drawer expense with no session", { note: "later" }, { changes: { session: undefined } }),
  toUpdateCase("an empty body", {}),
  toUpdateCase("only a note", { note: "later" }),
  toUpdateCase("a null note", { note: null }),
  toUpdateCase("a null receipt", { receiptFileId: null }, { changes: { receiptFileId: FILE_ID } }),
  toUpdateCase("a null note and receipt", { note: null, receiptFileId: null }, { changes: { receiptFileId: FILE_ID } }),
  toUpdateCase("a note of spaces", { note: "   " }),
  toUpdateCase("a note of 255 emoji with spaces around it", { note: `  ${EMOJI.repeat(255)}  ` }),
  toUpdateCase("a note of 256 characters", { note: "n".repeat(256) }),
  toLookupCase("an unknown expense", UNKNOWN_EXPENSE_ID, { note: "later" }),
  toLookupCase("an unknown expense and an empty body", UNKNOWN_EXPENSE_ID, {}),
  toLookupCase("an unknown expense and a bad body", UNKNOWN_EXPENSE_ID, { amount: 0 }),
  toLookupCase("a deleted expense", EXPENSE_ID, { note: "later" }, DELETED),
  toLookupCase("a null id", null, { note: "later" }),
  toLookupCase("an id in capitals", EXPENSE_ID.toUpperCase(), { amount: 900 }),
];

const toDeleteCase = (name: string, { changes, session = OPEN, id = EXPENSE_ID }: { changes?: TStoredChanges; session?: string; id?: string | null } = {}) =>
  toCase(name, { id }, { setup: [session, toStored(changes)] });

const DELETE_CASES = [
  toDeleteCase("a drawer expense with a pair while the drawer is open"),
  toDeleteCase("a drawer expense of a closed drawer", { session: CLOSED }),
  toDeleteCase("a drawer expense with no session", { changes: { session: undefined } }),
  toDeleteCase("an owner expense with a pair", { changes: AS_OWNER_EXPENSE }),
  toDeleteCase("an owner expense with no pair", { changes: { ...AS_OWNER_EXPENSE, ...NO_PAIR } }),
  toDeleteCase("a stored quantity of a fraction", { changes: { qty: 2.125 } }),
  toDeleteCase("a stored quantity of zero is still reversed", { changes: { qty: 0 } }),
  toDeleteCase("a stored consumable without a quantity", { changes: { qty: undefined } }),
  toDeleteCase("a stored quantity without a consumable", { changes: { consumable: undefined } }),
  toDeleteCase("a stored consumable that does not exist", { changes: { consumable: 999 } }),
  toDeleteCase("a deleted expense", { changes: DELETED }),
  toDeleteCase("an unknown expense", { id: UNKNOWN_EXPENSE_ID }),
  toDeleteCase("a null id", { id: null }),
  toDeleteCase("an id in capitals", { id: EXPENSE_ID.toUpperCase() }),
];

type TListed = Parameters<typeof toExpenseStatement>[0];

const toRows = (rows: readonly TListed[]) => rows.map(toExpenseStatement);

const LISTED = toRows([
  { n: 1, date: "2026-05-31", amount: 10, note: "last of May" },
  { n: 2, date: "2026-06-01", amount: 20, receiptFileId: FILE_ID },
  { n: 3, date: "2026-06-30", amount: 40, category: 2 },
  { n: 4, date: "2026-07-01", amount: 80, consumable: 1, qty: 1.5 },
  { n: 5, date: "2024-02-29", amount: 160, category: 2, refType: "loan", refId: toExpenseId(500) },
  { n: 6, date: "2026-06-15", amount: 320, deletedAt: CLOSED_AT },
  { n: 7, date: "2026-06-15", amount: 640, source: "drawer", session: 1, paidBy: CASHIER_ID },
]);

const toListCase = (name: string, query: TJson, setup: readonly string[] = LISTED) => toCase(name, { query }, { setup });

const EQUAL = toRows([3, 1, 4, 2].map((n) => ({ n, date: "2026-06-02", amount: n })));

const SAME_DATE = toRows([
  { n: 1, createdAt: "2026-06-03T00:00:00.000Z" },
  { n: 2, createdAt: "2026-06-01T00:00:00.000Z" },
  { n: 3, createdAt: "2026-06-02T00:00:00.000Z" },
]);

const DATE_FIRST = toRows([
  { n: 1, date: "2026-06-01", createdAt: "2026-06-09T00:00:00.000Z" },
  { n: 2, date: "2026-06-05", createdAt: "2026-06-02T00:00:00.000Z" },
]);

const LARGE = toRows([
  { n: 1, amount: 2_000_000_000 },
  { n: 2, amount: 2_000_000_000 },
]);

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...SHELF, ...LISTED], now: NOW })),
  toListCase("every expense that is not deleted", {}),
  toListCase("no expenses", {}, []),
  toListCase("q does not filter", { q: "nothing matches this" }),
  ...["2026-06", "2026-05", "2024-02", "2030-01", "0000-01", "2026-13", "2026-1", "june"].map((month) => toListCase(`the month ${month}`, { month })),
  toListCase("an empty month", { month: "" }),
  toListCase("a null month", { month: null }),
  toListCase("a number as the month", { month: 202606 }),
  toListCase("one category", { categoryId: CATEGORY_ID }),
  toListCase("an inactive category", { categoryId: OTHER_CATEGORY_ID }),
  toListCase("an unknown category", { categoryId: UNKNOWN_CATEGORY_ID }),
  toListCase("a category in capitals", { categoryId: CATEGORY_ID.toUpperCase() }),
  toListCase("an empty category", { categoryId: "" }),
  toListCase("a null category", { categoryId: null }),
  toListCase("a category that is not an id", { categoryId: "supplies" }),
  toListCase("a month and a category", { month: "2026-06", categoryId: CATEGORY_ID }),
  toListCase("a bad page and month", { page: 0, month: "june" }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and month", { q: "a".repeat(101), month: "june" }),
  toListCase("a bad month and category", { month: "june", categoryId: "supplies" }),
  toListCase("the first page of one", { pageSize: 1 }),
  toListCase("the second page of one", { page: 2, pageSize: 1 }),
  toListCase("a page past the rows keeps the total amount", { page: 9, pageSize: 1 }),
  toListCase("a filtered page keeps the filtered total", { month: "2026-06", categoryId: CATEGORY_ID, page: 2, pageSize: 1 }),
  toListCase("two large amounts", {}, LARGE),
  toListCase("expenses of one date and time, first page", { pageSize: 2 }, EQUAL),
  toListCase("expenses of one date and time, second page", { page: 2, pageSize: 2 }, EQUAL),
  toListCase("expenses of one date", {}, SAME_DATE),
  toListCase("a later date that was written first", {}, DATE_FIRST),
];

const toCategories = (names: readonly { name: string; isActive?: boolean }[]) => [
  "delete from public.expense_categories",
  ...names.map(({ name, isActive }, index) => toExpenseCategoryStatement({ n: index + 1, name, isActive })),
];

const NAMES = toCategories([{ name: "Zeta" }, { name: "Nora" }, { name: "alpha" }, { name: "Ñandu" }, { name: "Beta", isActive: false }]);

const toCategoriesCase = (name: string, { setup = NAMES, actor = AS_OWNER }: TCaseOptions = {}) => toCase(name, {}, { setup, actor });

const toCategoryHolderCase = (code: string, workspace: string) =>
  toCategoriesCase(`an employee with only ${code}`, {
    setup: [...NAMES, ...toHolderStatements([code])],
    actor: { actorId: WASHER_ID, workspace },
  });

const CATEGORY_CASES = [
  toCategoriesCase("the owner reads every category by name"),
  toCategoriesCase("the cashier reads every category by name", { actor: AS_CASHIER }),
  toCategoriesCase("no categories", { setup: toCategories([]) }),
  toCategoryHolderCase("expenses.view", "owner"),
  toCategoryHolderCase("expenses.record", "cashier"),
  toCategoryHolderCase("expenses.manage", "owner"),
];

const toCashierCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_CASHIER });

const toOwnerCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const RACE_SETUP = [...SHELF, OPEN, toStored({ qty: 2 })];

const toRace = (name: string, first: TRaceCall, second: TRaceCall, setup: readonly string[] = RACE_SETUP): TRace => ({ name, setup, first, second });

const CLOSE = toCashierCall("close_drawer", { body: { countedCash: 0 } });
const CREATE = toCashierCall("create_expense", { body: RESTOCK });
const DELETE = toOwnerCall("delete_expense", { id: EXPENSE_ID });

const toUpdateCall = (body: TJsonObject) => toOwnerCall("update_expense", { id: EXPENSE_ID, body });

const NEW_AMOUNT = toUpdateCall({ amount: 900 });
const NEW_QTY = toUpdateCall({ qty: 5 });

const OTHER_CASHIER = [...RACE_SETUP, ...toHolderStatements(["sales.counter"]), toDrawerSessionStatement({ n: 3, cashierId: WASHER_ID })];

export const expenseCases: TCasesByFunction = {
  create_expense: {
    ...rpcContract.create_expense,
    cases: CREATE_CASES,
    races: [
      toRace("a drawer expense and then a close", CREATE, CLOSE),
      toRace("a close and then a drawer expense", CLOSE, CREATE),
      toRace("two drawer expenses of one cashier", CREATE, toCashierCall("create_expense", { body: REQUIRED })),
      toRace("a close by one cashier does not block another", { ...CLOSE, actorId: WASHER_ID }, CREATE, OTHER_CASHIER),
    ],
  },
  update_expense: {
    ...rpcContract.update_expense,
    cases: UPDATE_CASES,
    races: [
      toRace("a new amount and then a close", NEW_AMOUNT, CLOSE),
      toRace("a close and then a new amount", CLOSE, NEW_AMOUNT),
      toRace("a close and then a new note", CLOSE, toUpdateCall({ note: "later" })),
      toRace("a delete and then an update", DELETE, NEW_QTY),
      toRace("two quantity changes", NEW_QTY, toUpdateCall({ qty: 7 })),
    ],
  },
  delete_expense: {
    ...rpcContract.delete_expense,
    cases: DELETE_CASES,
    races: [
      toRace("a delete and then a close", DELETE, CLOSE),
      toRace("a close and then a delete", CLOSE, DELETE),
      toRace("a new quantity and then a delete", NEW_QTY, DELETE),
      toRace("two deletes", DELETE, DELETE),
    ],
  },
  list_expenses: {
    ...rpcContract.list_expenses,
    cases: LIST_CASES,
    races: [],
  },
  list_expense_categories: {
    ...rpcContract.list_expense_categories,
    cases: CATEGORY_CASES,
    races: [],
  },
};
