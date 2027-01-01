import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_STOCK } from "./support/clearStock.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { STAFF_ACTORS } from "./support/staffActors.ts";
import { STOCK_NOW } from "./support/stockNow.ts";
import { toConsumableId } from "./support/toConsumableId.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toStockEntryStatement } from "./support/toStockEntryStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";
import { toUsageStatement } from "./support/toUsageStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER };

const UNKNOWN_CONSUMABLE_ID = toConsumableId(999);
const UNKNOWN_PRODUCT_ID = toStockProductId(999);
const INTERVAL_MAX = 2_147_483_647;

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER }: TCaseOptions = {}) => ({
  name,
  args,
  setup: [...CLEAR_STOCK, ...setup],
  now: STOCK_NOW,
  ...actor,
});

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: STOCK_NOW, ...AS_OWNER });

const toListCase = (name: string, setup: readonly string[] = [], actor = AS_OWNER) => toCase(name, {}, { setup, actor });

const toLevelCase = (name: string, reorderLevel: number, qtys: readonly number[]) =>
  toListCase(name, [toConsumableStatement({ n: 1, reorderLevel }), ...qtys.map((qty, index) => toStockEntryStatement({ n: index + 1, qty }))]);

const STOCKED = [toConsumableStatement({ n: 1, reorderLevel: 2 }), toStockEntryStatement({ n: 1, qty: 5 })];

const HOLDER = { actorId: WASHER_ID, workspace: "owner" };

const toHolderCase = (code: string, workspace: string) =>
  toListCase(`an employee with only ${code}`, [...toHolderStatements([code]), ...STOCKED], { ...HOLDER, workspace });

const LIST_CASES = [
  toListCase("no consumables"),
  toListCase("two created at one instant come back by id", [toConsumableStatement({ n: 2 }), toConsumableStatement({ n: 1 }), toConsumableStatement({ n: 3 })]),
  toListCase("the creation time decides before the id", [
    toConsumableStatement({ n: 1, createdAt: "2026-03-01T00:00:00.000Z" }),
    toConsumableStatement({ n: 2, createdAt: "2026-02-01T00:00:00.000Z" }),
  ]),
  toListCase("a consumable with no entries and a level", [toConsumableStatement({ n: 1, reorderLevel: 1 })]),
  toListCase("every kind of entry is summed and other consumables are left out", [
    toConsumableStatement({ n: 1, reorderLevel: 3, kind: "per_unit", intervalLiters: 500, intervalDays: 30 }),
    toConsumableStatement({ n: 2, reorderLevel: 1, kind: "maintenance" }),
    toStockEntryStatement({ n: 1, kind: "restock", qty: 20.125 }),
    toStockEntryStatement({ n: 2, kind: "stock_take", qty: -2.5 }),
    toStockEntryStatement({ n: 3, kind: "usage", qty: -3.001 }),
    toStockEntryStatement({ n: 4, kind: "maintenance", qty: -1 }),
    toStockEntryStatement({ n: 5, kind: "void", qty: 0.75 }),
    toStockEntryStatement({ n: 6, kind: "expense_reversal", qty: -4 }),
    toStockEntryStatement({ n: 7, consumable: 2, qty: 100 }),
  ]),
  toLevelCase("a negative on hand", 0, [1, -3.5]),
  toLevelCase("entries that add up to zero", 0, [1.5, -1.5]),
  toLevelCase("a fraction on hand", 0, [0.001]),
  toLevelCase("on hand exactly at the level", 2, [2]),
  toLevelCase("on hand just above the level", 2, [2.001]),
  toLevelCase("on hand exactly at one and a half times 0.7", 0.7, [1.05]),
  toLevelCase("on hand just above one and a half times 0.7", 0.7, [1.051]),
  toLevelCase("on hand exactly at one and a half times 0.1", 0.1, [0.15]),
  toLevelCase("on hand exactly at one and a half times 1.1", 1.1, [1.65]),
  toLevelCase("on hand just above one and a half times 1.1", 1.1, [1.651]),
  toLevelCase("a level of zero with nothing on hand", 0, []),
  toLevelCase("a level of zero with a little on hand", 0, [0.001]),
  toLevelCase("a level of zero with less than nothing", 0, [-0.001]),
  toListCase("usages come back by product creation and id", [
    toConsumableStatement({ n: 1 }),
    toConsumableStatement({ n: 2 }),
    toStockProductStatement({ n: 1, createdAt: "2026-03-01T00:00:00.000Z" }),
    toStockProductStatement({ n: 3 }),
    toStockProductStatement({ n: 2 }),
    toStockProductStatement({ n: 4, isActive: false, createdAt: "2026-02-01T00:00:00.000Z" }),
    toStockProductStatement({ n: 5, name: "Good 3 - 1L", parent: 3, label: "1L", createdAt: "2026-04-01T00:00:00.000Z" }),
    toStockProductStatement({ n: 6 }),
    toUsageStatement({ product: 1, qty: 0.5 }),
    toUsageStatement({ product: 3, qty: 1.25 }),
    toUsageStatement({ product: 2 }),
    toUsageStatement({ product: 4, qty: 3 }),
    toUsageStatement({ product: 5, qty: 0.001 }),
    toUsageStatement({ product: 6, consumable: 2, qty: 9 }),
  ]),
  ...STAFF_ACTORS.map(({ role, actor }) => toListCase(`a ${role} asks`, STOCKED, actor)),
  toHolderCase("inventory.view", "owner"),
  toHolderCase("inventory.stock", "cashier"),
  toHolderCase("expenses.view", "owner"),
  toHolderCase("expenses.record", "cashier"),
  toHolderCase("reports.view", "owner"),
  toHolderCase("inventory.logs", "staff"),
];

const GOOD: TJsonObject = { name: "Soap", unit: "L", kind: "general", reorderLevel: 2.5 };

const toCreateCase = (name: string, body: TJson, setup: readonly string[] = []) => toCase(name, { body }, { setup });

const toFieldCase = (name: string, changes: TJsonObject) => toCreateCase(name, { ...GOOD, ...changes });

const toWithout = (field: string) => Object.fromEntries(Object.entries(GOOD).filter(([key]) => key !== field));

const FIELD_VALUES: readonly { name: string; changes: TJsonObject }[] = [
  { name: "a null name", changes: { name: null } },
  { name: "a number as the name", changes: { name: 5 } },
  { name: "a list as the name", changes: { name: ["Soap"] } },
  { name: "an empty name", changes: { name: "" } },
  { name: "a blank name", changes: { name: "   " } },
  { name: "a name of unusual spaces only", changes: { name: "\u00a0\u3000\ufeff\u2028" } },
  { name: "a name inside unusual spaces", changes: { name: "\u00a0\u3000 Soap\u202f\u205f\u1680" } },
  { name: "a name inside characters that are not trimmed", changes: { name: "\u200bSoap\u0085\u180e" } },
  { name: "a name of 255 characters and spaces around it", changes: { name: `  ${"n".repeat(255)}  ` } },
  { name: "a name of 256 characters", changes: { name: "n".repeat(256) } },
  { name: "a name of 255 emoji", changes: { name: "\u{1f600}".repeat(255) } },
  { name: "a name of 256 emoji", changes: { name: "\u{1f600}".repeat(256) } },
  { name: "a null unit", changes: { unit: null } },
  { name: "a number as the unit", changes: { unit: 1 } },
  { name: "an empty unit", changes: { unit: "" } },
  { name: "a blank unit", changes: { unit: " \t " } },
  { name: "a unit of 16 characters", changes: { unit: "u".repeat(16) } },
  { name: "a unit of 17 characters", changes: { unit: "u".repeat(17) } },
  { name: "a unit of 16 emoji", changes: { unit: "\u{1f600}".repeat(16) } },
  { name: "a unit of 17 emoji", changes: { unit: "\u{1f600}".repeat(17) } },
  { name: "a null kind", changes: { kind: null } },
  { name: "a number as the kind", changes: { kind: 1 } },
  { name: "an unknown kind", changes: { kind: "bogus" } },
  { name: "a kind with a space", changes: { kind: "general " } },
  { name: "the per unit kind", changes: { kind: "per_unit" } },
  { name: "the maintenance kind", changes: { kind: "maintenance" } },
  { name: "a null reorder level", changes: { reorderLevel: null } },
  { name: "a text as the reorder level", changes: { reorderLevel: "5" } },
  { name: "a reorder level below zero", changes: { reorderLevel: -0.001 } },
  { name: "a reorder level of zero", changes: { reorderLevel: 0 } },
  { name: "a reorder level with four decimals", changes: { reorderLevel: 2.0005 } },
  { name: "a reorder level of one ten thousandth", changes: { reorderLevel: 0.0001 } },
  { name: "a reorder level of one ten millionth", changes: { reorderLevel: 1e-7 } },
  { name: "the highest reorder level", changes: { reorderLevel: 9_999_999.999 } },
  { name: "a reorder level that rounds down to the highest", changes: { reorderLevel: 9_999_999.9994 } },
];

const toIntervalValues = (field: string) =>
  [
    { name: "one", value: 1 },
    { name: "zero", value: 0 },
    { name: "a fraction", value: 1.5 },
    { name: "the highest", value: INTERVAL_MAX },
    { name: "one above the highest", value: INTERVAL_MAX + 1 },
    { name: "null", value: null },
    { name: "a text", value: "5" },
    { name: "a truth value", value: true },
  ].map(({ name, value }) => ({ name: `${name} as ${field}`, changes: { [field]: value } }));

const INTERVAL_VALUES = [...toIntervalValues("intervalLiters"), ...toIntervalValues("intervalDays")];

const BAD_PAIRS: readonly { name: string; changes: TJsonObject }[] = [
  { name: "a bad name and unit", changes: { name: "", unit: "" } },
  { name: "a bad unit and kind", changes: { unit: "", kind: "bogus" } },
  { name: "a bad kind and reorder level", changes: { kind: "bogus", reorderLevel: -1 } },
  { name: "a bad reorder level and liters", changes: { reorderLevel: -1, intervalLiters: 0 } },
  { name: "bad liters and days", changes: { intervalLiters: 0, intervalDays: 0 } },
];

const CREATE_CASES = [
  toCreateCase("a new consumable", GOOD),
  toCreateCase("a new consumable with both intervals", { ...GOOD, intervalLiters: 5000, intervalDays: 30 }),
  ...["name", "unit", "kind", "reorderLevel"].map((field) => toCreateCase(`a missing ${field}`, toWithout(field))),
  ...[...FIELD_VALUES, ...INTERVAL_VALUES, ...BAD_PAIRS].map(({ name, changes }) => toFieldCase(name, changes)),
  toCreateCase("the name of another consumable", GOOD, [toConsumableStatement({ n: 1, name: "Soap" })]),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "Soap"),
  toCreateCase("a null body", null),
];

const FILTER = [
  toConsumableStatement({ n: 1, name: "Filter", kind: "maintenance", reorderLevel: 4, intervalLiters: 5000, intervalDays: 90 }),
  toStockEntryStatement({ n: 1, qty: 5 }),
  toStockProductStatement({ n: 1 }),
  toUsageStatement({ product: 1, qty: 2 }),
];

const toUpdateCase = (name: string, body: TJson, id: TJson = toConsumableId(1)) => toCase(name, { id, body }, { setup: FILTER });

const ONE_FIELD: readonly TJsonObject[] = [
  { name: "  Carbon filter  " },
  { unit: " g " },
  { kind: "per_unit" },
  { reorderLevel: 10 },
  { intervalLiters: 100 },
  { intervalDays: 7 },
  { intervalLiters: null },
  { intervalDays: null },
];

const UPDATE_CASES = [
  ...ONE_FIELD.map((body) => toUpdateCase(`only ${JSON.stringify(body)}`, body)),
  toUpdateCase("an empty body writes nothing", {}),
  toUpdateCase("every field at once", { ...GOOD, intervalLiters: 1, intervalDays: 2 }),
  ...[...FIELD_VALUES, ...INTERVAL_VALUES, ...BAD_PAIRS].map(({ name, changes }) => toUpdateCase(`update with ${name}`, changes)),
  toCase(
    "a rename to the name of another consumable",
    { id: toConsumableId(1), body: { name: "Soap" } },
    { setup: [...FILTER, toConsumableStatement({ n: 2, name: "Soap" })] }
  ),
  toUpdateCase("an unknown consumable with a good body", { unit: "g" }, UNKNOWN_CONSUMABLE_ID),
  toUpdateCase("an unknown consumable with an empty body", {}, UNKNOWN_CONSUMABLE_ID),
  toUpdateCase("an unknown consumable with a bad body reports the body", { name: "" }, UNKNOWN_CONSUMABLE_ID),
  toUpdateCase("an unknown consumable id in capitals", { unit: "g" }, UNKNOWN_CONSUMABLE_ID.toUpperCase()),
  toUpdateCase("a known consumable id in capitals", { unit: "g" }, toConsumableId(1).toUpperCase()),
  toUpdateCase("a null consumable id", { unit: "g" }, null),
  toUpdateCase("a null consumable id with a bad body", { unit: "" }, null),
  toUpdateCase("a list as the update", []),
  toUpdateCase("a null update", null),
];

const SHELF = [
  toConsumableStatement({ n: 1, name: "Cap", reorderLevel: 1 }),
  toConsumableStatement({ n: 2, name: "Seal" }),
  toStockProductStatement({ n: 1, name: "Water" }),
  toStockProductStatement({ n: 2, name: "Juice", createdAt: "2026-02-01T00:00:00.000Z" }),
  toStockProductStatement({ n: 3, isActive: false, createdAt: "2026-03-01T00:00:00.000Z" }),
  toStockProductStatement({ n: 4, name: "Water - 1L", parent: 1, label: "1L", createdAt: "2026-04-01T00:00:00.000Z" }),
];

const OLD_ROWS = [toUsageStatement({ product: 1 }), toUsageStatement({ product: 2, qty: 2 }), toUsageStatement({ product: 1, consumable: 2, qty: 7 })];

const toRow = (product: number, qty: TJson = 1): TJsonObject => ({ productId: toStockProductId(product), qty });

const toBadRow = (changes: TJsonObject): TJsonObject => ({ ...toRow(1), ...changes });

const toPutCase = (name: string, body: TJson, { id = toConsumableId(1), rows = OLD_ROWS }: { id?: TJson; rows?: readonly string[] } = {}) =>
  toCase(name, { id, body }, { setup: [...SHELF, ...rows] });

const toRowsCase = (name: string, usages: TJson) => toPutCase(name, { usages });

const REPEATED = [toRow(1), toRow(1, 2)];

const PUT_CASES = [
  toRowsCase("rows are removed, kept and added together", [toRow(2, 5), toRow(4, 0.5)]),
  toRowsCase("rows sent out of order come back by product", [toRow(4), toRow(2), toRow(1)]),
  toRowsCase("an empty list removes every row", []),
  toPutCase("an empty list without rows before", { usages: [] }, { rows: [] }),
  toPutCase("the first rows", { usages: [toRow(2, 3)] }, { rows: [] }),
  toRowsCase("one product twice", REPEATED),
  toRowsCase("one product twice, once in capitals", [toRow(1), { productId: toStockProductId(1).toUpperCase(), qty: 2 }]),
  toRowsCase("a product id in capitals", [{ productId: toStockProductId(2).toUpperCase(), qty: 2 }]),
  toRowsCase("an unknown product first", [toRow(999), toRow(1)]),
  toRowsCase("an unknown product later", [toRow(1), toRow(2), toRow(999)]),
  toRowsCase("two unknown products report the lowest index", [toRow(1), toRow(998), toRow(999)]),
  toRowsCase("an unknown product id in capitals in a row", [{ productId: UNKNOWN_PRODUCT_ID.toUpperCase(), qty: 1 }]),
  toRowsCase("a repeated product beside an unknown one", [toRow(999), toRow(1), toRow(1)]),
  toRowsCase("a repeated unknown product", [toRow(999), toRow(999)]),
  toRowsCase("a bad row before a good one", [toRow(1, 0), toRow(2)]),
  toRowsCase("a bad row after a good one", [toRow(1), toRow(2, 0)]),
  toRowsCase("a bad productId and a bad qty", [{ productId: "water", qty: 0 }]),
  toRowsCase("a bad qty in the first row and a bad productId in the second", [toRow(1, 0), toBadRow({ productId: "water" })]),
  toRowsCase("a missing productId", [{ qty: 1 }]),
  toRowsCase("a null productId", [toBadRow({ productId: null })]),
  toRowsCase("a number as the productId", [toBadRow({ productId: 1 })]),
  toRowsCase("a missing qty", [{ productId: toStockProductId(1) }]),
  toRowsCase("a number as a row", [toRow(1), 5]),
  toRowsCase("a null row", [null]),
  toRowsCase("a list as a row", [[]]),
  ...[0, -1, 0.0001, 0.0005, 2.0005, "1", null, 9_999_999.999, 9_999_999.9994].map((qty) => toRowsCase(`a qty of ${JSON.stringify(qty)}`, [toRow(2, qty)])),
  toRowsCase("an inactive product", [toRow(3)]),
  toRowsCase("a variation", [toRow(4)]),
  toPutCase("no usages", {}),
  toPutCase("null usages", { usages: null }),
  toPutCase("a text as usages", { usages: "all" }),
  toPutCase("an object as usages", { usages: {} }),
  toPutCase("a list as the usage body", []),
  toPutCase("a text as the usage body", "usages"),
  toPutCase("a number as the usage body", 5),
  toPutCase("a null usage body", null),
  toPutCase("an unknown consumable with a good list", { usages: [toRow(1)] }, { id: UNKNOWN_CONSUMABLE_ID }),
  toPutCase("an unknown consumable with an empty list", { usages: [] }, { id: UNKNOWN_CONSUMABLE_ID }),
  toPutCase("an unknown consumable with a bad list reports the body", { usages: [toRow(1, 0)] }, { id: UNKNOWN_CONSUMABLE_ID }),
  toPutCase("an unknown consumable with a repeated product", { usages: REPEATED }, { id: UNKNOWN_CONSUMABLE_ID }),
  toPutCase("an unknown consumable with an unknown product", { usages: [toRow(999)] }, { id: UNKNOWN_CONSUMABLE_ID }),
  toPutCase("usages for a consumable id in capitals", { usages: [toRow(2)] }, { id: toConsumableId(1).toUpperCase() }),
  toPutCase("usages for an unknown consumable id in capitals", { usages: [] }, { id: UNKNOWN_CONSUMABLE_ID.toUpperCase() }),
  toPutCase("usages for a null consumable id", { usages: [toRow(1)] }, { id: null }),
];

const RACE_SETUP = [...CLEAR_STOCK, ...SHELF, ...OLD_ROWS, toStockEntryStatement({ n: 1, qty: 10 })];

const toPutCall = (usages: readonly TJsonObject[], consumable = 1) =>
  toCall("put_consumable_usages", { id: toConsumableId(consumable), body: { usages: [...usages] } });

const toUpdateCall = (body: TJsonObject, consumable = 1) => toCall("update_consumable", { id: toConsumableId(consumable), body });

const toProductCall = (body: TJsonObject) => toCall("update_product", { id: toStockProductId(1), body });

const STOCK_TAKE_CALL = toCall("create_stock_entry", { body: { kind: "stock_take", consumableId: toConsumableId(1), counted: 4, reason: "Count" } });

const FIRST_LIST = [toRow(1, 3), toRow(4, 4)];
const SECOND_LIST = [toRow(2, 5), toRow(4, 6)];

const toRace = (name: string, first: TRaceCall, second: TRaceCall) => ({ name, setup: RACE_SETUP, first, second });

export const consumableCases: TCasesByFunction = {
  list_consumables: {
    ...rpcContract.list_consumables,
    cases: LIST_CASES,
    races: [],
  },
  create_consumable: {
    ...rpcContract.create_consumable,
    cases: CREATE_CASES,
    races: [
      toRace("two consumables with one name", toCall("create_consumable", { body: GOOD }), toCall("create_consumable", { body: { ...GOOD, unit: "g" } })),
    ],
  },
  update_consumable: {
    ...rpcContract.update_consumable,
    cases: UPDATE_CASES,
    races: [
      toRace("two updates of different fields", toUpdateCall({ name: "Lid" }), toUpdateCall({ unit: "box" })),
      toRace("a stock take and then a rename", STOCK_TAKE_CALL, toUpdateCall({ name: "Lid" })),
      toRace("new usages and then a rename", toPutCall(FIRST_LIST), toUpdateCall({ name: "Lid" })),
      toRace("another consumable does not wait", toUpdateCall({ name: "Lid" }), toUpdateCall({ name: "Ring" }, 2)),
    ],
  },
  put_consumable_usages: {
    ...rpcContract.put_consumable_usages,
    cases: PUT_CASES,
    races: [
      toRace("two lists that differ", toPutCall(FIRST_LIST), toPutCall(SECOND_LIST)),
      toRace("two lists that differ, the other way round", toPutCall(SECOND_LIST), toPutCall(FIRST_LIST)),
      toRace("an empty list and then a full one", toPutCall([]), toPutCall(FIRST_LIST)),
      toRace("a full list and then an empty one", toPutCall(FIRST_LIST), toPutCall([])),
      toRace("a product is renamed before it is used", toProductCall({ name: "Spring water" }), toPutCall([toRow(1, 3)])),
      toRace("a product is deactivated before it is used", toProductCall({ active: false }), toPutCall([toRow(1, 3)])),
      toRace(
        "a variation is created before the parent is used",
        toCall("create_variation", { product_id: toStockProductId(1), body: { label: "5L", price: 100 } }),
        toPutCall([toRow(1, 3)])
      ),
      toRace("another consumable does not wait", toPutCall(FIRST_LIST), toPutCall(SECOND_LIST, 2)),
    ],
  },
};
