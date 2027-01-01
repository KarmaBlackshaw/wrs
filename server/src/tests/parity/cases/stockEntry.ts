import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_STOCK } from "./support/clearStock.ts";
import { CASHIER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { STOCK_NOW } from "./support/stockNow.ts";
import { toConsumableId } from "./support/toConsumableId.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toStockEntryStatement } from "./support/toStockEntryStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER; now?: string };

const UNKNOWN_CONSUMABLE_ID = toConsumableId(999);
const BEFORE_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MIDNIGHT = "2026-06-15T16:00:00.000Z";
const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };

const SHELF = [...CLEAR_STOCK, toConsumableStatement({ n: 1, name: "Cap" }), toConsumableStatement({ n: 2, name: "Seal" })];

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = STOCK_NOW }: TCaseOptions = {}) => ({
  name,
  args,
  setup: [...SHELF, ...setup],
  now,
  ...actor,
});

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: STOCK_NOW, ...AS_OWNER });

const toEntries = (qtys: readonly number[], consumable = 1) =>
  qtys.map((qty, index) => toStockEntryStatement({ n: consumable * 100 + index, consumable, qty }));

const RESTOCK: TJsonObject = { kind: "restock", consumableId: toConsumableId(1), qty: 3 };

const TAKE: TJsonObject = { kind: "stock_take", consumableId: toConsumableId(1), counted: 4, reason: "Monthly count" };

const ON_HAND = [...toEntries([10, -4]), ...toEntries([50], 2)];

const toCreateCase = (name: string, body: TJson, options: TCaseOptions = {}) => toCase(name, { body }, { setup: ON_HAND, ...options });

const toRestockCase = (name: string, changes: TJsonObject) => toCreateCase(name, { ...RESTOCK, ...changes });

const toTakeCase = (name: string, changes: TJsonObject) => toCreateCase(name, { ...TAKE, ...changes });

const toCountCase = (name: string, qtys: readonly number[], counted: number) =>
  toCreateCase(name, { ...TAKE, counted }, { setup: [...toEntries(qtys), ...toEntries([50], 2)] });

const toWithout = (body: TJsonObject, field: string) => Object.fromEntries(Object.entries(body).filter(([key]) => key !== field));

const BAD_RESTOCKS: readonly { name: string; changes: TJsonObject }[] = [
  { name: "a fraction of half a thousandth", changes: { qty: 0.0005 } },
  { name: "a fraction below half a thousandth", changes: { qty: 0.0004 } },
  { name: "one and half a thousandth", changes: { qty: 1.0005 } },
  { name: "a sum of fractions", changes: { qty: 0.30000000000000004 } },
  { name: "the highest qty", changes: { qty: 9_999_999.999 } },
  { name: "a qty that rounds down to the highest", changes: { qty: 9_999_999.9994 } },
  { name: "a qty of zero", changes: { qty: 0 } },
  { name: "a negative qty", changes: { qty: -1 } },
  { name: "a text as qty", changes: { qty: "3" } },
  { name: "a null qty", changes: { qty: null } },
  { name: "a reason", changes: { reason: "  Delivery  " } },
  { name: "a null reason", changes: { reason: null } },
  { name: "a blank reason", changes: { reason: "  \u3000 " } },
  { name: "a number as reason", changes: { reason: 5 } },
  { name: "a reason of 255 characters", changes: { reason: "r".repeat(255) } },
  { name: "a reason of 256 characters", changes: { reason: "r".repeat(256) } },
  { name: "a reason of 255 emoji", changes: { reason: "\u{1f600}".repeat(255) } },
  { name: "a bad kind and consumable", changes: { kind: "bogus", consumableId: "x" } },
  { name: "a bad kind and qty", changes: { kind: "bogus", qty: 0 } },
  { name: "a bad kind and reason", changes: { kind: "bogus", reason: "" } },
  { name: "a bad consumable and qty", changes: { consumableId: "x", qty: 0 } },
  { name: "a bad consumable and reason", changes: { consumableId: "x", reason: "" } },
  { name: "a bad qty and reason", changes: { qty: 0, reason: "" } },
  { name: "the kind usage", changes: { kind: "usage" } },
  { name: "the kind maintenance", changes: { kind: "maintenance" } },
  { name: "the kind void", changes: { kind: "void" } },
  { name: "the kind expense_reversal", changes: { kind: "expense_reversal" } },
  { name: "a number as kind", changes: { kind: 1 } },
  { name: "a null kind", changes: { kind: null } },
  { name: "a null consumable id", changes: { consumableId: null } },
  { name: "a number as consumable id", changes: { consumableId: 1 } },
  { name: "a product id as consumable id", changes: { consumableId: toStockProductId(1) } },
  { name: "an unknown consumable", changes: { consumableId: UNKNOWN_CONSUMABLE_ID } },
  { name: "an unknown consumable in capitals", changes: { consumableId: UNKNOWN_CONSUMABLE_ID.toUpperCase() } },
  { name: "a known consumable in capitals", changes: { consumableId: toConsumableId(1).toUpperCase() } },
];

const BAD_TAKES: readonly { name: string; changes: TJsonObject }[] = [
  { name: "a count of zero", changes: { counted: 0 } },
  { name: "a count with no difference", changes: { counted: 6 } },
  { name: "a count above on hand", changes: { counted: 8.25 } },
  { name: "a negative count", changes: { counted: -0.001 } },
  { name: "a text as count", changes: { counted: "4" } },
  { name: "a null count", changes: { counted: null } },
  { name: "a count at the highest", changes: { counted: 9_999_999.999 } },
  { name: "a count with a null reason", changes: { reason: null } },
  { name: "a count with a blank reason", changes: { reason: "   " } },
  { name: "a count with a reason of 255", changes: { reason: "r".repeat(255) } },
  { name: "a count with a reason of 256", changes: { reason: "r".repeat(256) } },
  { name: "a count with a bad consumable and count", changes: { consumableId: "x", counted: -1 } },
  { name: "a count with a bad consumable and reason", changes: { consumableId: "x", reason: "" } },
  { name: "a bad count and reason", changes: { counted: -1, reason: "" } },
  { name: "a count of an unknown consumable", changes: { consumableId: UNKNOWN_CONSUMABLE_ID } },
  { name: "a count of an unknown consumable with a bad count", changes: { consumableId: UNKNOWN_CONSUMABLE_ID, counted: -1 } },
  { name: "a count of a consumable in capitals", changes: { consumableId: toConsumableId(1).toUpperCase() } },
];

const HOLDER = { actorId: WASHER_ID, workspace: "owner" };

const toHolderCase = (code: string, workspace: string) =>
  toCreateCase(`an employee with only ${code}`, TAKE, { setup: [...toHolderStatements([code]), ...ON_HAND], actor: { ...HOLDER, workspace } });

const CREATE_CASES = [
  toCreateCase("a restock", RESTOCK),
  toCreateCase("a stock take", TAKE),
  toRestockCase("a restock of a fraction", { qty: 0.125 }),
  ...BAD_RESTOCKS.map(({ name, changes }) => toRestockCase(name, changes)),
  ...BAD_TAKES.map(({ name, changes }) => toTakeCase(name, changes)),
  toCreateCase("a restock without qty", toWithout(RESTOCK, "qty")),
  toCreateCase("a restock without a consumable", toWithout(RESTOCK, "consumableId")),
  toCreateCase("no kind", toWithout(RESTOCK, "kind")),
  toCreateCase("a count without counted", toWithout(TAKE, "counted")),
  toCreateCase("a count without a reason", toWithout(TAKE, "reason")),
  toCountCase("a difference of minus half a thousandth becomes zero", [1], 0.9995),
  toCountCase("a difference of minus one and a half thousandths becomes minus one", [1], 0.9985),
  toCountCase("a difference of plus half a thousandth goes up", [1], 1.0005),
  toCountCase("a difference of plus one and a half thousandths goes up", [1], 1.0015),
  toCountCase("a count over a negative on hand", [1, -3.5], 2),
  toCountCase("a count of zero over a negative on hand", [-3.5], 0),
  toCountCase("a count equal to a sum of fractions", [0.1, 0.2], 0.3),
  toCountCase("a count sent as a sum of fractions", [0.3], 0.30000000000000004),
  toCountCase("a count with no entries before", [], 2.0005),
  toCreateCase("a cashier restocks before midnight", RESTOCK, { actor: AS_CASHIER, now: BEFORE_MIDNIGHT }),
  toCreateCase("a cashier counts at midnight", TAKE, { actor: AS_CASHIER, now: MIDNIGHT }),
  toCreateCase("an owner counts before midnight", TAKE, { now: BEFORE_MIDNIGHT }),
  toCreateCase("an owner restocks at midnight", RESTOCK, { now: MIDNIGHT }),
  toHolderCase("inventory.stock", "cashier"),
  toHolderCase("inventory.manage", "owner"),
  toHolderCase("inventory.view", "owner"),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "restock"),
  toCreateCase("a null body", null),
];

const REF_ID = toStockProductId(7);
const INACTIVE_AUTHOR = `update public.employees set active = false where id = '${WASHER_ID}'`;

const HISTORY = [
  INACTIVE_AUTHOR,
  toStockEntryStatement({ n: 1, kind: "restock", qty: 5, createdAt: "2026-06-01T00:00:00.000Z" }),
  toStockEntryStatement({ n: 2, kind: "stock_take", qty: -1.5, reason: "Count", createdAt: BEFORE_MIDNIGHT }),
  toStockEntryStatement({ n: 3, kind: "usage", qty: -0.001, refType: "sale", refId: REF_ID, createdAt: MIDNIGHT }),
  toStockEntryStatement({ n: 4, consumable: 2, kind: "maintenance", qty: -1, refType: "maintenance_log", refId: REF_ID, createdBy: WASHER_ID }),
  toStockEntryStatement({ n: 5, consumable: 2, kind: "void", qty: 1, reason: "Voided", refType: "sale", createdBy: CASHIER_ID }),
  toStockEntryStatement({ n: 6, kind: "expense_reversal", qty: -2, refId: REF_ID }),
];

const TIED = [5, 2, 4, 1, 3].map((n) => toStockEntryStatement({ n, qty: n }));

const toListCase = (name: string, query: TJson, setup: readonly string[] = HISTORY) => toCase(name, { query }, { setup });

const toFilterCase = (name: string, consumableId: TJson) => toListCase(name, { consumableId });

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...SHELF, ...HISTORY], now: STOCK_NOW })),
  toListCase("every entry, newest first", {}),
  toListCase("no entries", {}, []),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toFilterCase("the entries of one consumable", toConsumableId(1)),
  toFilterCase("the entries of another consumable", toConsumableId(2)),
  toFilterCase("the entries of an unknown consumable", UNKNOWN_CONSUMABLE_ID),
  toFilterCase("an empty consumable filter", ""),
  toFilterCase("a null consumable filter", null),
  toFilterCase("a consumable filter that is not an id", "cap"),
  toFilterCase("a number as the consumable filter", 5),
  toFilterCase("a consumable filter in capitals", toConsumableId(1).toUpperCase()),
  toListCase("a bad page and consumable", { page: 0, consumableId: "cap" }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and consumable", { q: "a".repeat(101), consumableId: "cap" }),
  toListCase("the first page of entries created at one instant", { pageSize: 2 }, TIED),
  toListCase("the second page of entries created at one instant", { page: 2, pageSize: 2 }, TIED),
  toListCase("the last page of entries created at one instant", { page: 3, pageSize: 2 }, TIED),
  toListCase("a filtered page keeps the filtered total", { consumableId: toConsumableId(1), page: 2, pageSize: 2 }),
];

const RACE_SETUP = [...SHELF, ...ON_HAND];

const toEntryCall = (body: TJsonObject) => toCall("create_stock_entry", { body });

const toRenameCall = (name: string) => toCall("update_consumable", { id: toConsumableId(1), body: { name } });

const toRace = (name: string, first: TRaceCall, second: TRaceCall) => ({ name, setup: RACE_SETUP, first, second });

const FIRST_TAKE = toEntryCall(TAKE);
const SECOND_TAKE = toEntryCall({ ...TAKE, counted: 9 });
const FIRST_RESTOCK = toEntryCall(RESTOCK);

export const stockEntryCases: TCasesByFunction = {
  list_stock_entries: {
    ...rpcContract.list_stock_entries,
    cases: LIST_CASES,
    races: [],
  },
  create_stock_entry: {
    ...rpcContract.create_stock_entry,
    cases: CREATE_CASES,
    races: [
      toRace("two stock takes of one consumable", FIRST_TAKE, SECOND_TAKE),
      toRace("a restock and then a stock take", FIRST_RESTOCK, FIRST_TAKE),
      toRace("a stock take and then a restock", FIRST_TAKE, FIRST_RESTOCK),
      toRace("two restocks", FIRST_RESTOCK, toEntryCall({ ...RESTOCK, qty: 7 })),
      toRace("a rename and then a restock", toRenameCall("Lid"), FIRST_RESTOCK),
      toRace("a rename and then a stock take", toRenameCall("Lid"), FIRST_TAKE),
      toRace("another consumable does not wait", FIRST_TAKE, toEntryCall({ ...TAKE, consumableId: toConsumableId(2) })),
    ],
  },
};
