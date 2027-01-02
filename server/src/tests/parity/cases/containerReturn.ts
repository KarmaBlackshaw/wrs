import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { BAD_BODIES } from "./support/badBodies.ts";
import { COUNTER_NOW } from "./support/counterNow.ts";
import { COUNTER_SHELF } from "./support/counterShelf.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toContainerMovementStatement } from "./support/toContainerMovementStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toDepositEntryStatement } from "./support/toDepositEntryStatement.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toStationStockStatement } from "./support/toStationStockStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";

type TCode = "round" | "slim";
type TLine = { containerType: TCode; qty: number };
type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string } };
type TNamedBody = TCaseOptions & { name: string; body: TJson };
type TReturnOptions = TCaseOptions & { customer?: number; lines: readonly TLine[] };

const PLAIN = 1;
const OTHER = 2;
const WAIVED = 3;
const MAX_INT = 2_147_483_647;
const UNKNOWN_CUSTOMER_ID = "00000000-0000-4000-a710-0000000000ff";
const CLOSED_DRAWER = `update public.drawer_sessions set closed_at = '${SETUP_TIME}'`;

const round = (qty: number): TLine => ({ containerType: "round", qty });
const slim = (qty: number): TLine => ({ containerType: "slim", qty });

const toBody = ({ customer = PLAIN, lines }: TReturnOptions): TJsonObject => ({ customerId: toCustomerId(customer), lines: [...lines] });

const toRaw = (name: string, body: TJson, options: TCaseOptions = {}): TNamedBody => ({ name, body, ...options });

const toReturn = (name: string, { setup, actor, ...sent }: TReturnOptions): TNamedBody => ({ name, body: toBody(sent), setup, actor });

const toCase = ({ name, body, setup = [], actor = AS_CASHIER }: TNamedBody): TWrittenCase => ({
  name,
  args: { body },
  setup: [...COUNTER_SHELF, ...setup],
  now: COUNTER_NOW,
  ...actor,
});

const held = (n: number, qty: number, containerType: TCode = "round", customer = PLAIN) => toContainerMovementStatement({ n, customer, qty, containerType });

const FILE = toDepositEntryStatement;

const HELD_BOTH = [held(1, 3), held(2, 2, "slim"), held(3, 9, "round", OTHER)];
const FULL_FILE = [FILE({ n: 1, amount: 60_000 }), FILE({ n: 2, containerType: "slim", amount: 30_000 }), FILE({ n: 3, customer: OTHER, amount: 99_999 })];

const MIXED_FILE = [
  FILE({ n: 1, amount: 20_000 }),
  FILE({ n: 2, amount: 15_000 }),
  FILE({ n: 3, amount: 6000, kind: "refunded" }),
  FILE({ n: 4, amount: 300, kind: "forfeited" }),
  FILE({ n: 5, amount: 8888, kind: "waived" }),
  FILE({ n: 6, customer: OTHER, amount: 77_777 }),
  FILE({ n: 7, containerType: "slim", amount: 4444 }),
];

const HELD_EMPTY = `insert into public.container_movements
  (id, created_at, updated_at, container_type, qty, "full", customer_id, created_by, type, from_location, to_location)
  values ('00000000-0000-4000-a742-000000000099', '${SETUP_TIME}', '${SETUP_TIME}', 'round', 2, false, '${toCustomerId(PLAIN)}', '${AS_OWNER.actorId}',
    'to_customer', 'station', 'customer')`;

const RETURN_CASES = [
  toReturn("one type", { lines: [round(2)], setup: [...HELD_BOTH, ...FULL_FILE] }),
  toReturn("two types sent as slim and round", { lines: [slim(1), round(2)], setup: [...HELD_BOTH, ...FULL_FILE] }),
  toReturn("everything held", { lines: [round(3), slim(2)], setup: [...HELD_BOTH, ...FULL_FILE] }),
  toReturn("one more than held", { lines: [round(4)], setup: [...HELD_BOTH, ...FULL_FILE] }),
  toReturn("one more than held of the second type", { lines: [round(1), slim(3)], setup: [...HELD_BOTH, ...FULL_FILE] }),
  toReturn("one more than held of both types names the first line", { lines: [slim(3), round(4)], setup: [...HELD_BOTH, ...FULL_FILE] }),
  toReturn("full and empty containers held", { lines: [round(5)], setup: [held(1, 3), HELD_EMPTY] }),
  toReturn("nothing held", { lines: [round(1)], setup: FULL_FILE }),
  toReturn("a part given back before", {
    lines: [round(2)],
    setup: [held(1, 3), toContainerMovementStatement({ n: 2, customer: PLAIN, qty: 2, isReturn: true })],
  }),
];

const REFUND_CASES = [
  toReturn("the file is below the price of the containers", { lines: [round(2)], setup: [held(1, 3), FILE({ n: 1, amount: 39_999 })] }),
  toReturn("the file equals the price of the containers", { lines: [round(2)], setup: [held(1, 3), FILE({ n: 1, amount: 40_000 })] }),
  toReturn("the file is above the price of the containers", { lines: [round(2)], setup: [held(1, 3), FILE({ n: 1, amount: 40_001 })] }),
  toReturn("a file of every kind of entry", { lines: [round(2)], setup: [...HELD_BOTH, ...MIXED_FILE] }),
  toReturn("a file below zero for one type only", {
    lines: [round(1), slim(1)],
    setup: [...HELD_BOTH, FILE({ n: 1, amount: 500, kind: "refunded" }), FILE({ n: 2, containerType: "slim", amount: 7000 })],
  }),
  toReturn("a waived customer with a file", {
    customer: WAIVED,
    lines: [round(1)],
    setup: [held(1, 2, "round", WAIVED), FILE({ n: 1, customer: WAIVED, amount: 800 })],
  }),
  toReturn("nothing on file", { lines: [round(1)], setup: HELD_BOTH }),
  toReturn("a refund for one of two types", { lines: [slim(1), round(1)], setup: [...HELD_BOTH, FILE({ n: 1, amount: 900 })] }),
  toReturn("the file of a type that is not returned is left out", { lines: [slim(1)], setup: [...HELD_BOTH, ...MIXED_FILE] }),
  toReturn("a type with a deposit of zero", {
    lines: [round(1)],
    setup: [...HELD_BOTH, ...FULL_FILE, "update public.container_types set deposit_amount = 0 where code = 'round'"],
  }),
];

const ORDER_CASES = [
  toReturn("one type twice", { lines: [round(1), round(1)], setup: HELD_BOTH }),
  toRaw("an unknown customer", { customerId: UNKNOWN_CUSTOMER_ID, lines: [round(1)] }),
  toRaw("one type twice before an unknown customer", { customerId: UNKNOWN_CUSTOMER_ID, lines: [round(1), round(1)] }),
  toRaw("a customer id in capitals", { customerId: toCustomerId(PLAIN).toUpperCase(), lines: [round(1)] }, { setup: [...HELD_BOTH, ...FULL_FILE] }),
];

const ONE_LINE: TJsonObject = { containerType: "round", qty: 1 };
const GOOD: TJsonObject = { customerId: toCustomerId(PLAIN), lines: [ONE_LINE] };

const toFieldCases = (field: string, values: readonly (readonly [string, TJson])[]) =>
  values.map(([name, value]) => toRaw(`${field} ${name}`, { ...GOOD, [field]: value }, { setup: HELD_BOTH }));

const BODY_CASES = [
  ...BAD_BODIES.map(([name, body]) => toRaw(name, body)),
  toRaw("no customer", { lines: [ONE_LINE] }),
  toRaw("no lines", { customerId: toCustomerId(PLAIN) }),
  ...toFieldCases("customerId", [
    ["as null", null],
    ["as text", "customer"],
    ["as a number", 5],
  ]),
  ...toFieldCases("lines", [
    ["as null", null],
    ["as an empty list", []],
    ["as an object", {}],
    ["with a null line", [null]],
    ["with an unknown type", [{ ...ONE_LINE, containerType: "jug" }]],
    ["with a null type", [{ ...ONE_LINE, containerType: null }]],
    ["without a type", [{ qty: 1 }]],
    ["with a quantity of zero", [{ ...ONE_LINE, qty: 0 }]],
    ["with a fraction quantity", [{ ...ONE_LINE, qty: 1.5 }]],
    ["with a text quantity", [{ ...ONE_LINE, qty: "1" }]],
    ["without a quantity", [{ containerType: "round" }]],
    ["with a bad second line", [ONE_LINE, { containerType: "slim" }]],
  ]),
  toRaw("a bad customer id and bad lines", { customerId: "customer", lines: [] }),
];

const ACCESS_CASES = [
  toReturn("an employee with only sales.counter", {
    lines: [round(1)],
    actor: { actorId: WASHER_ID, workspace: "cashier" },
    setup: [...toHolderStatements(["sales.counter"]), toDrawerSessionStatement({ n: 3, cashierId: WASHER_ID }), ...HELD_BOTH, ...FULL_FILE],
  }),
];

const SHARED = [...RETURN_CASES, ...REFUND_CASES, ...ORDER_CASES, ...BODY_CASES, ...ACCESS_CASES];

const LARGE = [
  held(1, MAX_INT),
  held(2, MAX_INT, "slim"),
  ...[1, 2].flatMap((n) => [FILE({ n, amount: MAX_INT }), FILE({ n: n + 2, containerType: "slim", amount: MAX_INT })]),
];

const QUOTE_CASES = [
  ...SHARED,
  toReturn("sums above the integer limit", { lines: [round(1_000_000), slim(1_000_000)], setup: LARGE }),
  toReturn("a quote without an open drawer", { lines: [round(1)], setup: [CLOSED_DRAWER, ...HELD_BOTH] }),
];

const COMMIT_CASES = [
  ...SHARED,
  toReturn("no open drawer", { lines: [round(1)], setup: [CLOSED_DRAWER, ...HELD_BOTH] }),
  toReturn("no open drawer before one type twice", { lines: [round(1), round(1)], setup: [CLOSED_DRAWER] }),
  toRaw("a bad body before the closed drawer", { ...GOOD, lines: [] }, { setup: [CLOSED_DRAWER] }),
];

const OTHER_CASHIER = { ...AS_OWNER, workspace: "cashier" };

const toCall = (fn: string, args: TJsonObject, actor = AS_CASHIER): TRaceCall => ({ fn, args, now: COUNTER_NOW, ...actor });

const toCommitCall = (sent: TReturnOptions, actor = AS_CASHIER) => toCall("commit_container_return", { body: toBody(sent) }, actor);

const toQuoteCall = (sent: TReturnOptions, actor = OTHER_CASHIER) => toCall("quote_container_return", { body: toBody(sent) }, actor);

const toLoanCall = (customer: number, qty: number, actor = OTHER_CASHIER) =>
  toCall(
    "create_walk_in_sale",
    {
      body: { customerId: toCustomerId(customer), lines: [{ productId: toStockProductId(1), qty, borrowed: qty, returned: 0 }], paymentType: "cash" },
    },
    actor
  );

const COUNTER = [
  ...COUNTER_SHELF,
  ...HELD_BOTH,
  ...FULL_FILE,
  toStockProductStatement({ n: 1, name: "Round water", containerType: "round" }),
  `insert into public.prices (product_id, amount, effective_from) values ('${toStockProductId(1)}', 3000, '${SETUP_TIME}')`,
  toStationStockStatement({ n: 1, qty: 2 }),
];

const TWO_ROUND = { lines: [round(2)] };
const CLOSE_CALL = toCall("close_drawer", { body: { countedCash: 0 } });
const DEPOSIT_AMOUNT_CALL = toCall("update_container_type", { code: "round", body: { depositAmount: 1000 } }, AS_OWNER);
const WAIVE_CALL = toCall("set_customer_deposit_waiver", { id: toCustomerId(PLAIN), body: { waived: true } }, AS_OWNER);

const COMMIT_RACES = [
  { name: "two returns of the same containers", setup: COUNTER, first: toCommitCall(TWO_ROUND), second: toCommitCall(TWO_ROUND, OTHER_CASHIER) },
  { name: "a return before a loan of the same customer", setup: COUNTER, first: toCommitCall(TWO_ROUND), second: toLoanCall(PLAIN, 1) },
  {
    name: "a loan before a return of the same customer",
    setup: [...COUNTER, FILE({ n: 9, amount: 20_000 })],
    first: toLoanCall(PLAIN, 1),
    second: toCommitCall({ lines: [round(4)] }),
  },
  { name: "a return before another customer lends the returned containers", setup: COUNTER, first: toCommitCall(TWO_ROUND), second: toLoanCall(WAIVED, 4) },
  { name: "a loan of another customer before a return", setup: COUNTER, first: toLoanCall(WAIVED, 2), second: toCommitCall(TWO_ROUND) },
  { name: "a return before its drawer closes", setup: COUNTER, first: toCommitCall(TWO_ROUND), second: CLOSE_CALL },
  { name: "a drawer closes before a return", setup: COUNTER, first: CLOSE_CALL, second: toCommitCall(TWO_ROUND) },
  { name: "the deposit amount falls before a return", setup: COUNTER, first: DEPOSIT_AMOUNT_CALL, second: toCommitCall(TWO_ROUND) },
  { name: "the deposit is waived before a return", setup: COUNTER, first: WAIVE_CALL, second: toCommitCall(TWO_ROUND) },
];

const QUOTE_RACES = [
  { name: "a return before a quote", setup: COUNTER, first: toCommitCall(TWO_ROUND), second: toQuoteCall(TWO_ROUND) },
  { name: "a quote before a return", setup: COUNTER, first: toQuoteCall(TWO_ROUND), second: toCommitCall(TWO_ROUND) },
];

export const containerReturnCases: TCasesByFunction = {
  quote_container_return: { ...rpcContract.quote_container_return, cases: QUOTE_CASES.map(toCase), races: QUOTE_RACES },
  commit_container_return: { ...rpcContract.commit_container_return, cases: COMMIT_CASES.map(toCase), races: COMMIT_RACES },
};
