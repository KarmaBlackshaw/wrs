import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_PURCHASING } from "./support/clearPurchasing.ts";
import { CASHIER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toConsumableId } from "./support/toConsumableId.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toPurchaseLineStatement } from "./support/toPurchaseLineStatement.ts";
import { toPurchaseOrderId } from "./support/toPurchaseOrderId.ts";
import { toPurchaseOrderStatement } from "./support/toPurchaseOrderStatement.ts";
import { toPurchaseReceiptStatements } from "./support/toPurchaseReceiptStatements.ts";
import { toRaceCall } from "./support/toRaceCall.ts";
import { toSearchCases } from "./support/toSearchCases.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";
import { toSupplierId } from "./support/toSupplierId.ts";
import { toSupplierStatement } from "./support/toSupplierStatement.ts";

const EMOJI = "\u{1f600}";
const UNKNOWN_ORDER_ID = toPurchaseOrderId(999);
const ORDERED_AT = "2026-03-01T01:02:03.004Z";
const CLOSED_AT = "2026-04-05T16:07:08.090Z";
const EARLY = "2026-05-01T00:00:00.000Z";
const LATE = "2026-05-02T00:00:00.000Z";

const toCase = (name: string, args: TJsonObject, setup: readonly string[]) => ({ name, args, setup, ...AS_OWNER });

const CATALOG = [
  ...CLEAR_PURCHASING,
  "delete from public.consumables where id::text like '00000000-0000-4000-a800-%'",
  toSupplierStatement({ n: 1, name: "Aqua Parts" }),
  toSupplierStatement({ n: 2, name: "Closed Plastics", isActive: false }),
  toSupplierStatement({ n: 3, name: "Filter Works" }),
  toSupplierStatement({ n: 4, name: "Shut Trading", isActive: false }),
  toConsumableStatement({ n: 1, name: "Cap" }),
  toConsumableStatement({ n: 2, name: "Label", unit: "roll" }),
  toStockProductStatement({ n: 1, name: "Dispenser" }),
  toStockProductStatement({ n: 2, name: "Round Jug", containerType: "round" }),
  toStockProductStatement({ n: 3, name: "Slim Jug", containerType: "slim" }),
  toStockProductStatement({ n: 4, name: "Old Pump", isActive: false }),
];

const MIXED_LINES = [
  toPurchaseLineStatement({ n: 3, position: 3, product: 2, qty: 5, unitCost: 18_000 }),
  toPurchaseLineStatement({ n: 1, position: 1, consumable: 2, qty: 2.5, unitCost: 301 }),
  toPurchaseLineStatement({ n: 2, position: 2, product: 1, qty: 1.5, unitCost: 99 }),
];

const RECEIPTS = [
  ...toPurchaseReceiptStatements(1, {
    createdAt: EARLY,
    receivedBy: WASHER_ID,
    notes: "first box",
    lines: [
      { n: 2, line: 3, qty: 2, unitCost: 17_999 },
      { n: 1, line: 1, qty: 2.4, unitCost: 303 },
    ],
  }),
  ...toPurchaseReceiptStatements(2, { createdAt: LATE, lines: [{ n: 3, line: 3, qty: 1, unitCost: 0 }] }),
];

const DETAIL_ROWS = [
  ...CATALOG,
  toPurchaseOrderStatement({
    n: 1,
    number: 1,
    status: "partly_received",
    expectedOn: "2026-03-09",
    notes: "Deliver to the back",
    createdBy: CASHIER_ID,
    orderedAt: ORDERED_AT,
    createdAt: EARLY,
  }),
  ...MIXED_LINES,
  ...RECEIPTS,
  toPurchaseOrderStatement({ n: 2, supplier: 2, status: "cancelled", closedAt: CLOSED_AT }),
];

const toGetCase = (name: string, id: TJson, setup: readonly string[] = DETAIL_ROWS) => toCase(name, { id }, setup);

const toHalfRows = (lines: readonly { qty: number; unitCost: number }[]) => [
  ...CATALOG,
  toPurchaseOrderStatement({ n: 1, status: "partly_received" }),
  ...lines.map(({ qty, unitCost }, index) => toPurchaseLineStatement({ n: index + 1, consumable: 1, qty, unitCost })),
  ...toPurchaseReceiptStatements(1, { lines: lines.map(({ qty, unitCost }, index) => ({ n: index + 1, line: index + 1, qty, unitCost })) }),
];

const ROUNDING: readonly { name: string; lines: readonly { qty: number; unitCost: number }[] }[] = [
  { name: "half a centavo on one line", lines: [{ qty: 0.5, unitCost: 5 }] },
  {
    name: "half a centavo on two lines",
    lines: [
      { qty: 0.5, unitCost: 3 },
      { qty: 0.5, unitCost: 3 },
    ],
  },
  {
    name: "just under and just at half a centavo",
    lines: [
      { qty: 0.001, unitCost: 499 },
      { qty: 0.001, unitCost: 500 },
    ],
  },
  { name: "a line that costs nothing", lines: [{ qty: 3, unitCost: 0 }] },
  { name: "a half that float misses", lines: [{ qty: 1.005, unitCost: 100 }] },
];

const GET_CASES = [
  toGetCase("an order with every kind of line and two receipts", toPurchaseOrderId(1)),
  toGetCase("a cancelled order without lines", toPurchaseOrderId(2)),
  toGetCase("two receipts at one instant", toPurchaseOrderId(1), [
    ...CATALOG,
    toPurchaseOrderStatement({ n: 1, status: "partly_received" }),
    ...MIXED_LINES,
    ...toPurchaseReceiptStatements(2, { lines: [{ n: 2, line: 1 }] }),
    ...toPurchaseReceiptStatements(3, { lines: [{ n: 3, line: 2 }] }),
    ...toPurchaseReceiptStatements(1, { lines: [{ n: 1, line: 3 }] }),
  ]),
  ...ROUNDING.map(({ name, lines }) => toGetCase(name, toPurchaseOrderId(1), toHalfRows(lines))),
  toGetCase("an unknown order", UNKNOWN_ORDER_ID),
  toGetCase("an unknown order in capitals", UNKNOWN_ORDER_ID.toUpperCase()),
  toGetCase("a known order in capitals", toPurchaseOrderId(1).toUpperCase()),
  toGetCase("a null id", null),
];

const toOrderRow = (n: number, options: Omit<Parameters<typeof toPurchaseOrderStatement>[0], "n">) => toPurchaseOrderStatement({ n, ...options });

const LIST_ROWS = [
  ...CATALOG,
  toOrderRow(1, { number: 99 }),
  toOrderRow(2, { number: 101, supplier: 3, status: "ordered", orderedAt: ORDERED_AT }),
  toOrderRow(3, { number: 1000, status: "partly_received", createdBy: CASHIER_ID }),
  toOrderRow(4, { number: 10_000, supplier: 2, status: "received", closedAt: CLOSED_AT }),
  toOrderRow(5, { number: 1, supplier: 3, status: "cancelled", expectedOn: "2026-06-01", notes: "late" }),
  toPurchaseLineStatement({ n: 1, order: 3, position: 1, consumable: 1, qty: 0.5, unitCost: 3 }),
  toPurchaseLineStatement({ n: 2, order: 3, position: 2, consumable: 2, qty: 0.5, unitCost: 3 }),
  toPurchaseLineStatement({ n: 3, order: 2, position: 1, product: 2, qty: 10, unitCost: 500 }),
  ...toPurchaseReceiptStatements(1, {
    order: 3,
    lines: [
      { n: 1, line: 1, qty: 0.5, unitCost: 5 },
      { n: 2, line: 2, qty: 0.25, unitCost: 10 },
    ],
  }),
  ...toPurchaseReceiptStatements(2, { order: 3, lines: [{ n: 3, line: 2, qty: 0.25, unitCost: 10 }] }),
];

const toListCase = (name: string, query: TJson, setup: readonly string[] = LIST_ROWS) => toCase(name, { query }, setup);

const SEARCH_NAMES = ["Niño Trading", "100% Pure", "Under_score", "Back\\slash", "Plain"];

const SEARCH_ROWS = [
  ...CLEAR_PURCHASING,
  ...SEARCH_NAMES.map((name, index) => toSupplierStatement({ n: index + 1, name })),
  ...SEARCH_NAMES.map((_, index) => toPurchaseOrderStatement({ n: index + 1, supplier: index + 1 })),
];

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 99 }).map((written) => ({ ...written, setup: LIST_ROWS })),
  ...toSearchCases({ setup: SEARCH_ROWS }),
  toListCase("every order, highest number first", {}),
  toListCase("no orders", {}, CATALOG),
  ...["draft", "ordered", "partly_received", "received", "cancelled"].map((status) => toListCase(`the ${status} orders`, { status })),
  toListCase("an unknown status", { status: "sent" }),
  toListCase("a status in capitals", { status: "DRAFT" }),
  toListCase("an empty status and supplier", { status: "", supplierId: "" }),
  toListCase("a null status and supplier", { status: null, supplierId: null }),
  toListCase("the orders of one supplier", { supplierId: toSupplierId(3) }),
  toListCase("the orders of one supplier in capitals", { supplierId: toSupplierId(3).toUpperCase() }),
  toListCase("the orders of an unknown supplier", { supplierId: toSupplierId(999) }),
  toListCase("a supplier filter that is not an id", { supplierId: "aqua" }),
  toListCase("a number as the supplier filter", { supplierId: 5 }),
  toListCase("a status and a supplier together", { status: "cancelled", supplierId: toSupplierId(3) }),
  toListCase("search by order number", { q: "po-0001" }),
  toListCase("search by a number of five digits", { q: "PO-1000" }),
  toListCase("search across number and supplier", { q: "0099 aqua" }),
  toListCase("search by supplier name within a status", { q: "filter", status: "ordered" }),
  toListCase("the second page", { page: 2, pageSize: 2 }),
  toListCase("the last page", { page: 3, pageSize: 2 }),
  toListCase("a filtered page keeps the filtered total", { supplierId: toSupplierId(1), page: 2, pageSize: 1 }),
  toListCase("a bad page and status", { page: 0, status: "sent" }),
  toListCase("a bad pageSize and status", { pageSize: 0, status: "sent" }),
  toListCase("a bad status and supplier", { status: "sent", supplierId: "aqua" }),
  toListCase("a bad supplier and q", { supplierId: "aqua", q: "a".repeat(101) }),
  toListCase("a bad status and q", { status: "sent", q: "a".repeat(101) }),
];

const toConsumableLine = (changes: TJsonObject = {}, n = 1): TJsonObject => ({
  consumableId: toConsumableId(n),
  qty: 2,
  unitCost: 300,
  ...changes,
});

const toProductLine = (n: number, changes: TJsonObject = {}): TJsonObject => ({
  productId: toStockProductId(n),
  qty: 3,
  unitCost: 100,
  ...changes,
});

const toWithout = (body: TJsonObject, field: string) => Object.fromEntries(Object.entries(body).filter(([key]) => key !== field));

const NEW_LINES = [toConsumableLine({ qty: 2.5 }), toProductLine(2, { unitCost: 18_000 }), toProductLine(1, { qty: 1.5 })];

const BAD_DATES: readonly { label: string; value: TJson }[] = [
  { label: "a month that does not exist", value: "2026-13-01" },
  { label: "a leap day in a common year", value: "2026-02-29" },
  { label: "a leap day in a leap year", value: "2028-02-29" },
  { label: "the year zero", value: "0000-01-01" },
  { label: "the year one", value: "0001-01-01" },
  { label: "a date without leading zeros", value: "2026-1-1" },
  { label: "a date with a time", value: "2026-01-01T00:00:00Z" },
  { label: "a date with a space before it", value: " 2026-01-01" },
  { label: "a blank date", value: "" },
  { label: "a number as the date", value: 20_260_101 },
];

const NOTES: readonly { label: string; value: TJson }[] = [
  { label: "null notes", value: null },
  { label: "blank notes", value: " \u3000 " },
  { label: "notes with spaces around them", value: "\u00a0 Call first \ufeff" },
  { label: "notes of 500 characters", value: "n".repeat(500) },
  { label: "notes of 501 characters", value: "n".repeat(501) },
  { label: "notes of 500 emoji", value: EMOJI.repeat(500) },
  { label: "a number as notes", value: 5 },
];

const BAD_LINES: readonly { label: string; lines: TJson }[] = [
  { label: "no item", lines: [{ qty: 1, unitCost: 1 }] },
  { label: "two null items", lines: [{ productId: null, consumableId: null, qty: 1, unitCost: 1 }] },
  { label: "both items", lines: [toConsumableLine({ productId: toStockProductId(1) })] },
  { label: "a product and a null consumable", lines: [toProductLine(1, { consumableId: null })] },
  { label: "a consumable and a null product", lines: [toConsumableLine({ productId: null })] },
  { label: "a repeated item", lines: [toConsumableLine(), toConsumableLine({ qty: 1 })] },
  { label: "a product id that is not an id", lines: [toProductLine(1, { productId: "pump" })] },
  { label: "a consumable id that is not an id", lines: [toConsumableLine({ consumableId: "cap" })] },
  { label: "a number as product id", lines: [toProductLine(1, { productId: 5 })] },
  { label: "an empty consumable id", lines: [toConsumableLine({ consumableId: "" })] },
  { label: "a second line with an id that is not an id", lines: [toConsumableLine(), toProductLine(1, { productId: "pump" })] },
  { label: "a bad id with a bad quantity", lines: [toConsumableLine({ consumableId: "cap", qty: 0 })] },
  { label: "a null line", lines: [null] },
  { label: "a number as a line", lines: [toConsumableLine(), 5] },
  { label: "a list as a line", lines: [[]] },
  { label: "an unknown product", lines: [toProductLine(999)] },
  { label: "an unknown consumable on the second line", lines: [toConsumableLine(), toConsumableLine({}, 999)] },
  { label: "a consumable id as product id", lines: [toProductLine(1, { productId: toConsumableId(1) })] },
  { label: "a product id as consumable id", lines: [toConsumableLine({ consumableId: toStockProductId(1) })] },
  { label: "items in capitals", lines: [toConsumableLine({ consumableId: toConsumableId(1).toUpperCase() })] },
  { label: "an unknown product before a bad quantity", lines: [toProductLine(999), toConsumableLine({ qty: 0 })] },
  { label: "a bad quantity before an unknown product", lines: [toConsumableLine({ qty: 0 }), toProductLine(999)] },
  { label: "half a round container", lines: [toConsumableLine(), toProductLine(2, { qty: 1.5 })] },
  { label: "a thousandth over a slim container", lines: [toProductLine(3, { qty: 1.001 })] },
  { label: "whole containers", lines: [toProductLine(2, { qty: 2 }), toProductLine(3, { qty: 1 })] },
  { label: "a fraction of a plain product", lines: [toProductLine(1, { qty: 0.001 })] },
  { label: "an inactive product", lines: [toProductLine(4)] },
];

const LINE_VALUES: readonly { label: string; changes: TJsonObject }[] = [
  { label: "a quantity of zero", changes: { qty: 0 } },
  { label: "a quantity below a thousandth", changes: { qty: 0.0001 } },
  { label: "a quantity with four decimals", changes: { qty: 2.0005 } },
  { label: "a quantity that is a sum of fractions", changes: { qty: 0.30000000000000004 } },
  { label: "a quantity of one thousandth", changes: { qty: 0.001 } },
  { label: "the highest quantity", changes: { qty: 9_999_999.999, unitCost: 100 } },
  { label: "a quantity above the highest", changes: { qty: 10_000_000 } },
  { label: "a text as quantity", changes: { qty: "1" } },
  { label: "a null quantity", changes: { qty: null } },
  { label: "a negative quantity", changes: { qty: -1 } },
  { label: "a negative cost", changes: { unitCost: -1 } },
  { label: "a cost of zero", changes: { unitCost: 0 } },
  { label: "a cost with a fraction", changes: { unitCost: 1.5 } },
  { label: "a null cost", changes: { unitCost: null } },
  { label: "a text as cost", changes: { unitCost: "1" } },
  { label: "the highest cost", changes: { qty: 0.001, unitCost: 2_147_483_647 } },
  { label: "a cost above the highest", changes: { qty: 0.001, unitCost: 2_147_483_648 } },
];

const LINE_COUNTS: readonly { label: string; lines: TJson }[] = [
  { label: "null lines", lines: null },
  { label: "no line in the list", lines: [] },
  { label: "100 lines", lines: Array.from({ length: 100 }, () => toConsumableLine({ qty: 1, unitCost: 1 })) },
  { label: "101 lines", lines: Array.from({ length: 101 }, () => toConsumableLine({ qty: 1, unitCost: 1 })) },
  { label: "an object as lines", lines: {} },
  { label: "a text as lines", lines: "Cap" },
];

const ONE_ORDER = [...CATALOG, toPurchaseOrderStatement({ n: 9, number: 500 })];

const NEW_ORDER: TJsonObject = { supplierId: toSupplierId(1), expectedOn: "2026-07-01", notes: "Call first", lines: NEW_LINES };

const toCreateCase = (name: string, body: TJson) => toCase(name, { body }, ONE_ORDER);

const toNewCase = (name: string, changes: TJsonObject) => toCreateCase(name, { ...NEW_ORDER, ...changes });

const CREATE_CASES = [
  toNewCase("an order with every kind of line", {}),
  toCreateCase("an order with only what is required", { supplierId: toSupplierId(1), lines: [toConsumableLine()] }),
  toCreateCase("an order without a supplier", toWithout(NEW_ORDER, "supplierId")),
  toNewCase("a null supplier", { supplierId: null }),
  toNewCase("a supplier that is not an id", { supplierId: "aqua" }),
  toNewCase("a number as supplier", { supplierId: 5 }),
  toNewCase("an unknown supplier", { supplierId: toSupplierId(999) }),
  toNewCase("an inactive supplier", { supplierId: toSupplierId(2) }),
  toNewCase("a supplier in capitals", { supplierId: toSupplierId(1).toUpperCase() }),
  toNewCase("a null date", { expectedOn: null }),
  ...BAD_DATES.map(({ label, value }) => toNewCase(label, { expectedOn: value })),
  ...NOTES.map(({ label, value }) => toNewCase(label, { notes: value })),
  toCreateCase("an order without lines", toWithout(NEW_ORDER, "lines")),
  ...LINE_COUNTS.map(({ label, lines }) => toNewCase(label, { lines })),
  ...BAD_LINES.map(({ label, lines }) => toNewCase(label, { lines })),
  ...LINE_VALUES.map(({ label, changes }) => toNewCase(label, { lines: [toConsumableLine(), toConsumableLine(changes, 2)] })),
  toNewCase("a line without a quantity", { lines: [toWithout(toConsumableLine(), "qty")] }),
  toNewCase("a line without a cost", { lines: [toWithout(toConsumableLine(), "unitCost")] }),
  toNewCase("a bad supplier and date", { supplierId: "aqua", expectedOn: "2026-13-01" }),
  toNewCase("a bad date and notes", { expectedOn: "2026-13-01", notes: 5 }),
  toNewCase("bad notes and no lines", { notes: 5, lines: [] }),
  toNewCase("a bad date and no lines", { expectedOn: "2026-13-01", lines: [] }),
  toNewCase("an unknown supplier with a bad line", { supplierId: toSupplierId(999), lines: [toConsumableLine({ qty: 0 })] }),
  toNewCase("an inactive supplier with an unknown product", { supplierId: toSupplierId(2), lines: [toProductLine(999)] }),
  toCreateCase("a null body", null),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "order"),
];

const toDraft = (n: number, supplier: number) => toPurchaseOrderStatement({ n, supplier, expectedOn: "2026-03-09", notes: "Keep me", createdBy: CASHIER_ID });

const toOldLines = (order: number, first: number) => [
  toPurchaseLineStatement({ n: first, order, position: 1, consumable: 1, qty: 4, unitCost: 250 }),
  toPurchaseLineStatement({ n: first + 1, order, position: 2, product: 1, qty: 1, unitCost: 900 }),
];

const EDIT_ROWS = [
  ...CATALOG,
  toDraft(1, 1),
  ...toOldLines(1, 1),
  toDraft(2, 2),
  ...toOldLines(2, 3),
  toPurchaseOrderStatement({ n: 3, status: "ordered", orderedAt: ORDERED_AT }),
  toPurchaseOrderStatement({ n: 4, status: "partly_received", orderedAt: ORDERED_AT }),
  toPurchaseOrderStatement({ n: 5, status: "received", closedAt: CLOSED_AT }),
  toPurchaseOrderStatement({ n: 6, status: "cancelled", closedAt: CLOSED_AT }),
];

const toEditCase = (name: string, body: TJson, id: TJson = toPurchaseOrderId(1)) => toCase(name, { id, body }, EDIT_ROWS);

const UPDATE_CASES = [
  toEditCase("every field and new lines", {
    supplierId: toSupplierId(3),
    expectedOn: "2026-07-01",
    notes: "New note",
    lines: NEW_LINES,
  }),
  toEditCase("an empty body", {}),
  toEditCase("a new supplier only", { supplierId: toSupplierId(3) }),
  toEditCase("a new date only", { expectedOn: "2026-07-01" }),
  toEditCase("a cleared date", { expectedOn: null }),
  ...BAD_DATES.map(({ label, value }) => toEditCase(label, { expectedOn: value })),
  ...NOTES.map(({ label, value }) => toEditCase(label, { notes: value })),
  toEditCase("the same supplier", { supplierId: toSupplierId(1) }),
  toEditCase("an inactive supplier", { supplierId: toSupplierId(2) }),
  toEditCase("an unknown supplier", { supplierId: toSupplierId(999) }),
  toEditCase("a null supplier", { supplierId: null }),
  toEditCase("a supplier that is not an id", { supplierId: "aqua" }),
  toEditCase("the same inactive supplier", { supplierId: toSupplierId(2) }, toPurchaseOrderId(2)),
  toEditCase("the same inactive supplier in capitals", { supplierId: toSupplierId(2).toUpperCase() }, toPurchaseOrderId(2)),
  toEditCase("another inactive supplier", { supplierId: toSupplierId(4) }, toPurchaseOrderId(2)),
  toEditCase("notes of an order with an inactive supplier", { notes: "still editable" }, toPurchaseOrderId(2)),
  toEditCase("fewer lines", { lines: [toConsumableLine({ qty: 4, unitCost: 250 })] }),
  toEditCase("more lines", { lines: [...NEW_LINES, toConsumableLine({}, 2)] }),
  toEditCase("the same lines reordered", {
    lines: [toProductLine(1, { qty: 1, unitCost: 900 }), toConsumableLine({ qty: 4, unitCost: 250 })],
  }),
  toEditCase("the same lines again", { lines: [toConsumableLine({ qty: 4, unitCost: 250 }), toProductLine(1, { qty: 1, unitCost: 900 })] }),
  ...LINE_COUNTS.map(({ label, lines }) => toEditCase(label, { lines })),
  ...BAD_LINES.map(({ label, lines }) => toEditCase(label, { lines })),
  ...LINE_VALUES.map(({ label, changes }) => toEditCase(label, { lines: [toConsumableLine(), toConsumableLine(changes, 2)] })),
  ...[3, 4, 5, 6].flatMap((n) => [
    toEditCase(`an edit of order ${n}, which is no draft`, { notes: "late" }, toPurchaseOrderId(n)),
    toEditCase(`bad fields on order ${n}, which is no draft`, { supplierId: "aqua", expectedOn: "x", lines: [] }, toPurchaseOrderId(n)),
  ]),
  toEditCase("an inactive supplier with a bad date", { supplierId: toSupplierId(2), expectedOn: "2026-13-01" }),
  toEditCase("an unknown supplier with a bad line", { supplierId: toSupplierId(999), lines: [toConsumableLine({ qty: 0 })] }),
  toEditCase("a bad supplier and date", { supplierId: "aqua", expectedOn: "2026-13-01" }),
  toEditCase("a bad date and notes", { expectedOn: "2026-13-01", notes: 5 }),
  toEditCase("bad notes and no lines", { notes: 5, lines: [] }),
  toEditCase("an unknown order", { notes: "x" }, UNKNOWN_ORDER_ID),
  toEditCase("an unknown order with a bad field", { supplierId: "aqua" }, UNKNOWN_ORDER_ID),
  toEditCase("an unknown order in capitals", {}, UNKNOWN_ORDER_ID.toUpperCase()),
  toEditCase("a known order in capitals", { notes: "x" }, toPurchaseOrderId(1).toUpperCase()),
  toEditCase("a null id", {}, null),
  toEditCase("a null body", null),
  toEditCase("a list as the body", []),
  toEditCase("a null body for an unknown order", null, UNKNOWN_ORDER_ID),
];

const toCreateCall = (changes: TJsonObject = {}) => toRaceCall("create_purchase_order", { body: { ...NEW_ORDER, ...changes } });

const toEditCall = (body: TJsonObject) => toRaceCall("update_purchase_order", { id: toPurchaseOrderId(1), body });

const SEND_CALL = toRaceCall("send_purchase_order", { id: toPurchaseOrderId(1) });

const toRace = (name: string, first: TRaceCall, second: TRaceCall) => ({ name, setup: EDIT_ROWS, first, second });

export const purchaseOrderCases: TCasesByFunction = {
  list_purchase_orders: {
    ...rpcContract.list_purchase_orders,
    cases: LIST_CASES,
    races: [],
  },
  get_purchase_order: {
    ...rpcContract.get_purchase_order,
    cases: GET_CASES,
    races: [],
  },
  create_purchase_order: {
    ...rpcContract.create_purchase_order,
    cases: CREATE_CASES,
    races: [toRace("two new orders", toCreateCall(), toCreateCall({ supplierId: toSupplierId(3), lines: [toConsumableLine()] }))],
  },
  update_purchase_order: {
    ...rpcContract.update_purchase_order,
    cases: UPDATE_CASES,
    races: [
      toRace("two new sets of lines", toEditCall({ lines: NEW_LINES }), toEditCall({ lines: [toConsumableLine({}, 2)] })),
      toRace("a new supplier and then new notes", toEditCall({ supplierId: toSupplierId(3) }), toEditCall({ notes: "second" })),
      toRace("new lines and then a send", toEditCall({ lines: NEW_LINES }), SEND_CALL),
      toRace("a send and then an edit", SEND_CALL, toEditCall({ lines: NEW_LINES })),
    ],
  },
};
