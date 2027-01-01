import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";
import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRace, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_PURCHASING } from "./support/clearPurchasing.ts";
import { CLEAR_STOCK } from "./support/clearStock.ts";
import { STOCK_NOW } from "./support/stockNow.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toPurchaseLineId } from "./support/toPurchaseLineId.ts";
import { toPurchaseLineStatement } from "./support/toPurchaseLineStatement.ts";
import { toPurchaseOrderId } from "./support/toPurchaseOrderId.ts";
import { toPurchaseOrderStatement } from "./support/toPurchaseOrderStatement.ts";
import { toPurchaseReceiptStatements } from "./support/toPurchaseReceiptStatements.ts";
import { toRaceCall } from "./support/toRaceCall.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";
import { toSupplierStatement } from "./support/toSupplierStatement.ts";

type TReceived = { line: number; qty: number; unitCost?: number };
type TOrderSetup = { status?: TPurchaseOrderStatus; number?: number; closedAt?: string; received?: readonly TReceived[]; extra?: readonly string[] };

const ORDERED_AT = "2026-06-01T01:00:00.000Z";
const ID = toPurchaseOrderId(1);
const SECOND_ID = toPurchaseOrderId(2);
const UNKNOWN_ID = "00000000-0000-4000-ac00-0000000000ff";

const CATALOG = [
  ...CLEAR_PURCHASING,
  ...CLEAR_STOCK,
  toConsumableStatement({ n: 1, name: "Cap" }),
  toConsumableStatement({ n: 2, name: "Seal" }),
  toStockProductStatement({ n: 1, name: "Slim gallon", containerType: "slim" }),
  toStockProductStatement({ n: 2, name: "Round gallon", containerType: "round" }),
  toStockProductStatement({ n: 3, name: "Dispenser" }),
  toStockProductStatement({ n: 4, name: "Faucet gallon", containerType: "slim" }),
  toSupplierStatement({ n: 1 }),
];

const LINES = [
  toPurchaseLineStatement({ n: 1, consumable: 1, qty: 10, unitCost: 250 }),
  toPurchaseLineStatement({ n: 2, product: 1, qty: 5, unitCost: 900 }),
  toPurchaseLineStatement({ n: 3, product: 3, qty: 4, unitCost: 1200 }),
  toPurchaseLineStatement({ n: 4, consumable: 2, qty: 0.3, unitCost: 25 }),
  toPurchaseLineStatement({ n: 5, product: 2, qty: 6, unitCost: 800 }),
  toPurchaseLineStatement({ n: 6, product: 4, qty: 2, unitCost: 700 }),
];

const toReceipt = (received: readonly TReceived[]) => {
  if (received.length === 0) {
    return [];
  }

  return toPurchaseReceiptStatements(1, { lines: received.map((line, index) => ({ n: index + 1, ...line })) });
};

const toSetup = ({ status = "ordered", number, closedAt, received = [], extra = [] }: TOrderSetup = {}) => [
  ...CATALOG,
  toPurchaseOrderStatement({ n: 1, number, status, orderedAt: ORDERED_AT, closedAt }),
  ...LINES,
  ...toReceipt(received),
  ...extra,
];

const OTHER_ORDER = [
  toPurchaseOrderStatement({ n: 2, status: "ordered", orderedAt: ORDERED_AT }),
  toPurchaseLineStatement({ n: 11, order: 2, position: 1, product: 1, qty: 3, unitCost: 900 }),
];

const toLine = (line: number, qty: TJson = 1): TJsonObject => ({ lineId: toPurchaseLineId(line), qty });

const EVERY_LINE = [toLine(1, 10), toLine(2, 5), toLine(3, 4), toLine(4, 0.3), toLine(5, 6), toLine(6, 2)];
const ONE_LINE = [toLine(1, 3)];
const ALL_BUT_FIRST = EVERY_LINE.slice(1);

const toArgsCase = (name: string, args: TJsonObject, setup: TOrderSetup = {}): TWrittenCase => ({
  name,
  args,
  setup: toSetup(setup),
  now: STOCK_NOW,
  ...AS_OWNER,
});

const toBodyCase = (name: string, body: TJson, setup?: TOrderSetup) => toArgsCase(name, { id: ID, body }, setup);

const toLinesCase = (name: string, lines: TJson, setup?: TOrderSetup) => toBodyCase(name, { lines }, setup);

const toNotesCase = (name: string, notes: TJson) => toBodyCase(name, { notes, lines: ONE_LINE });

const toCostCase = (name: string, unitCost: TJson) => toLinesCase(name, [{ ...toLine(1, 3), unitCost }]);

const toQtyCase = (name: string, qty: TJson) => toLinesCase(name, [toLine(1, qty)]);

const toStatusCase = (status: TPurchaseOrderStatus) => toLinesCase(`an order that is ${status}`, ONE_LINE, { status });

const toPartly = (received: readonly TReceived[]): TOrderSetup => ({ status: "partly_received", received });

const HUNDRED = Array.from({ length: 100 }, (_, index) => index + 101);

const HUNDRED_LINES = HUNDRED.map((n, index) => toPurchaseLineStatement({ n, position: index + 7, consumable: 1, qty: 1, unitCost: 1 }));

const SHAPE_CASES = [
  toBodyCase("a null body", null),
  toBodyCase("a list as the body", []),
  toBodyCase("a text as the body", "all"),
  toBodyCase("no lines", {}),
  toLinesCase("null lines", null),
  toLinesCase("an empty list of lines", []),
  toLinesCase("lines that are not a list", toLine(1)),
  toLinesCase(
    "101 lines",
    Array.from({ length: 101 }, () => toLine(1))
  ),
  toLinesCase(
    "100 lines",
    HUNDRED.map((n) => toLine(n)),
    { extra: HUNDRED_LINES }
  ),
  toLinesCase("a text as a line", [toLine(1), "x"]),
  toLinesCase("a null line", [null]),
  toLinesCase("a list as a line", [[]]),
  toLinesCase("a line without qty", [{ lineId: toPurchaseLineId(1) }]),
  toLinesCase("a line without an id", [{ qty: 1 }]),
  toLinesCase("a null line id", [toLine(1), { lineId: null, qty: 1 }]),
  toLinesCase("a number as line id", [{ lineId: 1, qty: 1 }]),
  toLinesCase("a text that is not an id", [{ lineId: "cap", qty: 1 }]),
  toLinesCase("a bad line id with a bad qty", [{ lineId: "cap", qty: 0 }]),
  toLinesCase("a line id in capitals", [{ lineId: toPurchaseLineId(1).toUpperCase(), qty: 1 }]),
];

const VALUE_CASES = [
  toQtyCase("a qty of zero", 0),
  toQtyCase("a qty of a tenth of a thousandth", 0.0001),
  toQtyCase("a qty with four decimals", 2.0005),
  toQtyCase("the smallest qty", 0.001),
  toQtyCase("the highest qty", 9_999_999.999),
  toQtyCase("a qty above the highest", 10_000_000),
  toQtyCase("a negative qty", -1),
  toQtyCase("a text as qty", "1"),
  toQtyCase("a null qty", null),
  toCostCase("a null cost takes the order cost", null),
  toCostCase("a cost of zero", 0),
  toCostCase("another cost", 199),
  toLinesCase("the highest cost", [{ ...toLine(1), unitCost: 2_147_483_647 }]),
  toCostCase("a cost above the highest", 2_147_483_648),
  toCostCase("a negative cost", -1),
  toCostCase("a cost with a fraction", 1.5),
  toCostCase("a text as cost", "1"),
  toLinesCase("half a centavo goes up", [{ ...toLine(1, 0.5), unitCost: 25 }]),
  toNotesCase("null notes", null),
  toNotesCase("blank notes", "  \u3000 "),
  toNotesCase("notes with spaces around them", "  Delivered  "),
  toNotesCase("notes of 500 emoji", "\u{1f600}".repeat(500)),
  toNotesCase("notes of 501 characters", "n".repeat(501)),
  toNotesCase("a number as notes", 5),
  toBodyCase("bad notes and bad lines", { notes: 5, lines: [] }),
];

const LINE_CASES = [
  toLinesCase("every line at once", EVERY_LINE),
  toLinesCase("the rest of a partly received order", [toLine(1, 6), ...ALL_BUT_FIRST], toPartly([{ line: 1, qty: 4 }])),
  toLinesCase("the rest of one line while others stay open", [toLine(1, 6)], toPartly([{ line: 1, qty: 4 }])),
  toLinesCase(
    "a fraction that completes a sum of fractions",
    [...EVERY_LINE.slice(0, 3), toLine(4, 0.2), ...EVERY_LINE.slice(4)],
    toPartly([{ line: 4, qty: 0.1 }])
  ),
  toLinesCase("one thousandth over", [toLine(1, 10.001)]),
  toLinesCase("a sum of fractions as qty", [toLine(4, 0.30000000000000004)]),
  toLinesCase("over with 2.5 left", [toLine(1, 3)], toPartly([{ line: 1, qty: 7.5 }])),
  toLinesCase("over with 10 left", [toLine(1, 11)]),
  toLinesCase("over with nothing left", [toLine(1, 0.001)], toPartly([{ line: 1, qty: 10 }])),
  toLinesCase("the second line over", [toLine(1, 3), toLine(2, 6)]),
  toLinesCase("the same line twice", [toLine(1), toLine(1)]),
  toLinesCase("the same line in two letter cases", [toLine(1), { lineId: toPurchaseLineId(1).toUpperCase(), qty: 1 }]),
  toLinesCase("a line of another order", [toLine(1), toLine(11)], { extra: OTHER_ORDER }),
  toLinesCase("an unknown line", [toLine(999)]),
  toLinesCase("a part of a container", [toLine(1), toLine(2, 1.5)]),
  toLinesCase("a part of a plain product", [toLine(3, 1.5)]),
  toLinesCase("more containers than left and a part of one", [toLine(2, 5.5)]),
  toLinesCase("a consumable, a container and a plain product", [toLine(1, 2.5), toLine(2, 2), toLine(3, 1)]),
  toLinesCase("two lines of one container type", [toLine(2, 2), toLine(6, 1)]),
  toLinesCase("two container types against code order", [toLine(2, 2), toLine(5, 3)]),
  toLinesCase("a line over before a malformed line", [toLine(1, 11), "x"]),
  toLinesCase("an unknown line before a bad qty", [toLine(999), toLine(1, 0)]),
];

const ORDER_CASES = [
  toStatusCase("draft"),
  toStatusCase("ordered"),
  toStatusCase("partly_received"),
  toStatusCase("received"),
  toStatusCase("cancelled"),
  toLinesCase("a draft order with malformed lines", ["x"], { status: "draft" }),
  toLinesCase("a draft order with no lines", [], { status: "draft" }),
  toArgsCase("an unknown order with a bad body", { id: UNKNOWN_ID, body: { lines: [] } }),
  toArgsCase("an unknown order with malformed lines", { id: UNKNOWN_ID, body: { lines: ["x"] } }),
  toArgsCase("an unknown order in capitals", { id: UNKNOWN_ID.toUpperCase(), body: { lines: ONE_LINE } }),
  toArgsCase("no order id", { id: null, body: { lines: ONE_LINE } }),
  toArgsCase("an order id in capitals", { id: ID.toUpperCase(), body: { lines: ONE_LINE } }),
  toLinesCase("a part received order that still carries a closing time", ONE_LINE, { closedAt: ORDERED_AT }),
  toLinesCase("an order numbered above four digits", ONE_LINE, { number: 10_000 }),
  toLinesCase("an order of an inactive supplier", ONE_LINE, { extra: ["update public.suppliers set active = false"] }),
  toLinesCase("an inactive product", [toLine(2)], { extra: ["update public.products set active = false"] }),
];

const toReceiveCall = (lines: TJson, id = ID) => toRaceCall("receive_purchase_order", { id, body: { lines } });

const toOrderCall = (fn: string, args: TJsonObject = {}) => toRaceCall(fn, { id: ID, ...args });

const toRace = (name: string, [first, second]: readonly [TRaceCall, TRaceCall], setup?: TOrderSetup): TRace => ({ name, setup: toSetup(setup), first, second });

const PART = toReceiveCall(ONE_LINE);
const UPDATE = toOrderCall("update_purchase_order", { body: { notes: "Later" } });
const CANCEL = toOrderCall("cancel_purchase_order");
const CLOSE = toOrderCall("close_purchase_order");
const SEND = toOrderCall("send_purchase_order");

const RACES = [
  toRace("two receipts of one line that do not both fit", [toReceiveCall([toLine(1, 6)]), toReceiveCall([toLine(1, 6)])]),
  toRace("two receipts of one line that fill it", [toReceiveCall([toLine(1, 6)]), toReceiveCall([toLine(1, 4)])]),
  toRace("two receipts that finish the order together", [toReceiveCall([toLine(1, 10)]), toReceiveCall(ALL_BUT_FIRST)]),
  toRace("two orders with one container type", [toReceiveCall([toLine(2, 2)]), toReceiveCall([toLine(11, 2)], SECOND_ID)], { extra: OTHER_ORDER }),
  toRace("a send and then a receipt", [SEND, PART], { status: "draft" }),
  toRace("an edit and then a receipt", [UPDATE, PART], { status: "draft" }),
  toRace("a receipt and then an edit", [PART, UPDATE]),
  toRace("a cancel and then a receipt", [CANCEL, PART]),
  toRace("a receipt and then a cancel", [PART, CANCEL]),
  toRace("a close and then a receipt", [CLOSE, PART], toPartly([{ line: 1, qty: 4 }])),
  toRace("a receipt and then a close", [PART, CLOSE]),
  toRace("a last receipt and then a close", [toReceiveCall([toLine(1, 10), ...ALL_BUT_FIRST]), CLOSE]),
];

export const purchaseReceivingCases: TCasesByFunction = {
  receive_purchase_order: {
    ...rpcContract.receive_purchase_order,
    cases: [...SHAPE_CASES, ...VALUE_CASES, ...LINE_CASES, ...ORDER_CASES],
    races: RACES,
  },
};
