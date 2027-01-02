import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { BAD_BODIES } from "./support/badBodies.ts";
import { CLEAR_STOCK } from "./support/clearStock.ts";
import { COUNTER_NOW } from "./support/counterNow.ts";
import { COUNTER_SHELF } from "./support/counterShelf.ts";
import { DELETE_SLIM_TYPE } from "./support/deleteSlimType.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toContainerMovementStatement } from "./support/toContainerMovementStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toDepositEntryStatement } from "./support/toDepositEntryStatement.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";
import { toStationStockStatement } from "./support/toStationStockStatement.ts";
import { toStockEntryStatement } from "./support/toStockEntryStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";
import { toUsageStatement } from "./support/toUsageStatement.ts";

type TLine = { product: number; qty?: number; borrowed?: number; returned?: number };
type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string }; now?: string };
type TNamedBody = TCaseOptions & { name: string; body: TJson };
type TSaleOptions = TCaseOptions & {
  customer?: number;
  lines: readonly TLine[];
  paymentType?: "cash" | "e_wallet" | "credit";
  deposit?: TJson;
  depositMethod?: TJson;
};
type TPriceSetup = { product: number; amount: number; from?: string };
type TTierSetup = { n: number; product?: number; type?: "retail" | "wholesale"; minQty: number; amount: number };
type TSpecialSetup = { customer?: number; product?: number; amount: number | null; from?: string };

const ONE_MS_LATER = "2026-06-15T04:00:00.001Z";
const BEFORE_NEW_PRICE = "2026-06-10T00:00:00.000Z";
const NEW_PRICE_TIME = "2026-06-12T00:00:00.000Z";

const ROUND = 1;
const SLIM = 2;
const ICE = 3;
const ROUND_BOTTLE = 4;
const INACTIVE = 5;
const PRICELESS = 6;
const JUG = 7;

const PLAIN = 1;
const CREDIT = 2;
const WAIVED = 3;
const WHOLESALE = 4;

const UNKNOWN_PRODUCT_ID = "00000000-0000-4000-a900-0000000000ff";
const UNKNOWN_CUSTOMER_ID = "00000000-0000-4000-a710-0000000000ff";

const toPriceStatement = ({ product, amount, from = SETUP_TIME }: TPriceSetup) =>
  `insert into public.prices (product_id, amount, effective_from) values ('${toStockProductId(product)}', ${amount}, '${from}')`;

const toTierStatement = ({ n, product = ROUND, type, minQty, amount }: TTierSetup) =>
  `insert into public.price_tiers (id, product_id, customer_type, min_qty, amount, effective_from)
    values ('00000000-0000-4000-a601-${String(n).padStart(12, "0")}', '${toStockProductId(product)}', ${type === undefined ? "null" : `'${type}'`}, ${minQty},
      ${amount}, '${SETUP_TIME}')`;

const toSpecialStatement = ({ customer = PLAIN, product = ROUND, amount, from = SETUP_TIME }: TSpecialSetup) =>
  `insert into public.customer_prices (customer_id, product_id, amount, effective_from)
    values ('${toCustomerId(customer)}', '${toStockProductId(product)}', ${amount ?? "null"}, '${from}')`;

const toLimitStatement = (value: number) => toSettingStatement({ key: "customer.creditLimit", value, effectiveFrom: SETUP_TIME });

const toPaymentStatement = ({ n, amount, isVoided = false }: { n: number; amount: number; isVoided?: boolean }) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, voided_at)
    values ('00000000-0000-4000-a752-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${toCustomerId(CREDIT)}', ${amount}, '${OWNER_ID}',
      'owner', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;

const toChargeStatement = ({ n, amount, isVoided = false }: { n: number; amount: number; isVoided?: boolean }) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, customer_id, amount, payment_type, voided_at)
    values ('00000000-0000-4000-a753-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${toDrawerSessionId(9)}', '${toCustomerId(CREDIT)}',
      ${amount}, 'credit', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;

const ADD_JUG_TYPE = "insert into public.container_types (code, deliverable, deposit_amount) values ('jug', false, 500)";
const CLEAR_LIMIT = "delete from public.settings where key = 'customer.creditLimit'";
const FREE_ROUND_TYPE = "update public.container_types set deposit_amount = 0 where code = 'round'";

const GOODS = [
  ...CLEAR_STOCK,
  ...COUNTER_SHELF,
  toCustomerStatement({ n: WHOLESALE, lastName: "Wholesale" }),
  `update public.customers set customer_type = 'wholesale' where id = '${toCustomerId(WHOLESALE)}'`,
  CLEAR_LIMIT,
  toLimitStatement(50_000),
  toStockProductStatement({ n: ROUND, name: "Round water", containerType: "round" }),
  toStockProductStatement({ n: SLIM, name: "Slim water", containerType: "slim" }),
  toStockProductStatement({ n: ICE, name: "ice" }),
  toStockProductStatement({ n: ROUND_BOTTLE, name: "Ñandu bottle", containerType: "round" }),
  toStockProductStatement({ n: INACTIVE, name: "Old water", containerType: "round", isActive: false }),
  toStockProductStatement({ n: PRICELESS, name: "Priceless" }),
  toPriceStatement({ product: ROUND, amount: 3000 }),
  toPriceStatement({ product: SLIM, amount: 2500 }),
  toPriceStatement({ product: ICE, amount: 1700 }),
  toPriceStatement({ product: ROUND_BOTTLE, amount: 901 }),
  toPriceStatement({ product: INACTIVE, amount: 800 }),
  toStationStockStatement({ n: 1, qty: 5 }),
  toStationStockStatement({ n: 2, qty: 3, isFull: false }),
  toStationStockStatement({ n: 3, containerType: "slim", qty: 4 }),
  toStationStockStatement({ n: 4, containerType: "slim", qty: 2, isFull: false }),
  toConsumableStatement({ n: 1 }),
  toConsumableStatement({ n: 2 }),
  toConsumableStatement({ n: 3 }),
  toUsageStatement({ product: ROUND, consumable: 1, qty: 1 }),
];

const toLine = ({ product, qty = 1, borrowed = 0, returned = 0 }: TLine): TJsonObject => ({ productId: toStockProductId(product), qty, borrowed, returned });

const toBody = ({ customer, lines, paymentType = "cash", deposit, depositMethod }: TSaleOptions): TJsonObject => ({
  ...(customer === undefined ? {} : { customerId: toCustomerId(customer) }),
  lines: lines.map(toLine),
  paymentType,
  ...(deposit === undefined ? {} : { deposit }),
  ...(depositMethod === undefined ? {} : { depositMethod }),
});

const toRaw = (name: string, body: TJson, options: TCaseOptions = {}): TNamedBody => ({ name, body, ...options });

const toSale = (name: string, { setup, actor, now, ...sale }: TSaleOptions): TNamedBody => ({
  name,
  body: toBody({ setup, actor, now, ...sale }),
  setup,
  actor,
  now,
});

const toCase = ({ name, body, setup = [], actor = AS_CASHIER, now = COUNTER_NOW }: TNamedBody): TWrittenCase => ({
  name,
  args: { body },
  setup: [...GOODS, ...setup],
  now,
  ...actor,
});

const toDeposit = (lines: readonly { containerType: string; qty?: number; amount: number }[], method = "cash"): TJsonObject => ({
  method,
  lines: lines.map(({ containerType, qty = 1, amount }) => ({ containerType, qty, amount })),
});

const toRoundDeposit = (amount: number, qty = 1) => toDeposit([{ containerType: "round", qty, amount }]);

const toHeld = (n: number, qty: number, { customer = PLAIN, containerType = "round" }: { customer?: number; containerType?: string } = {}) =>
  toContainerMovementStatement({ n, customer, qty, containerType });

const ONE_ROUND = [{ product: ROUND }];
const LEND_ROUND = [{ product: ROUND, borrowed: 1 }];

const LEND_BOTH = [
  { product: SLIM, borrowed: 1 },
  { product: ROUND, borrowed: 1 },
];

const MONEY = [
  toSale("two lines with other quantities and prices", {
    lines: [
      { product: ROUND, qty: 3 },
      { product: ICE, qty: 7 },
      { product: ROUND_BOTTLE, qty: 2 },
    ],
  }),
  toSale("paid by e-wallet", { customer: PLAIN, lines: [{ product: SLIM, qty: 2 }], paymentType: "e_wallet" }),
  toSale("paid on credit", {
    customer: CREDIT,
    lines: [
      { product: ROUND, qty: 2 },
      { product: ICE, qty: 3 },
    ],
    paymentType: "credit",
  }),
];

const OWN_LIMIT = (limit: number) => `update public.customers set credit_limit = ${limit} where id = '${toCustomerId(CREDIT)}'`;
const ICE_CHARGE = { customer: CREDIT, lines: [{ product: ICE, qty: 10 }], paymentType: "credit" } as const;

const SPENT = [
  toDeliveryStatement({ n: 1, customer: CREDIT, at: SETUP_TIME, amount: 20_000 }),
  toChargeStatement({ n: 1, amount: 25_000 }),
  toPaymentStatement({ n: 1, amount: 12_000 }),
];

const NOT_COUNTED = [
  toDeliveryStatement({ n: 2, customer: CREDIT, at: SETUP_TIME, amount: 30_000, isVoided: true }),
  toDeliveryStatement({ n: 3, customer: CREDIT, at: SETUP_TIME, amount: 30_000, type: "cash" }),
  toDeliveryStatement({ n: 4, customer: PLAIN, at: SETUP_TIME, amount: 30_000 }),
  toChargeStatement({ n: 2, amount: 30_000, isVoided: true }),
  toPaymentStatement({ n: 2, amount: 30_000, isVoided: true }),
];

const CREDIT_CASES = [
  toSale("credit exactly at the default limit", { ...ICE_CHARGE, setup: [CLEAR_LIMIT, toLimitStatement(17_000)] }),
  toSale("credit one centavo above the default limit", { ...ICE_CHARGE, setup: [CLEAR_LIMIT, toLimitStatement(16_999)] }),
  toSale("credit for a customer without credit", { ...ICE_CHARGE, customer: PLAIN }),
  toSale("credit with no limit at all", { ...ICE_CHARGE, setup: [CLEAR_LIMIT] }),
  toSale("an own limit above the default", { ...ICE_CHARGE, setup: [CLEAR_LIMIT, toLimitStatement(100), OWN_LIMIT(17_000)] }),
  toSale("an own limit below the default", { ...ICE_CHARGE, setup: [OWN_LIMIT(16_999)] }),
  toSale("an own limit of zero", { ...ICE_CHARGE, setup: [OWN_LIMIT(0)] }),
  toSale("an own limit without a default", { ...ICE_CHARGE, setup: [CLEAR_LIMIT, OWN_LIMIT(17_000)] }),
  toSale("two charges less a payment leave exactly enough", { ...ICE_CHARGE, setup: [OWN_LIMIT(50_000), ...SPENT, ...NOT_COUNTED] }),
  toSale("two charges less a payment leave one centavo too little", { ...ICE_CHARGE, setup: [OWN_LIMIT(49_999), ...SPENT, ...NOT_COUNTED] }),
  toSale("a customer who paid too much", { ...ICE_CHARGE, setup: [OWN_LIMIT(5000), toPaymentStatement({ n: 1, amount: 12_000 })] }),
  toSale("a cash sale above the credit limit", { ...ICE_CHARGE, paymentType: "cash", setup: [OWN_LIMIT(0)] }),
  toSale("credit off and the deposit missing", { customer: PLAIN, lines: LEND_ROUND, paymentType: "credit" }),
  toSale("over the limit and the deposit missing", { customer: CREDIT, lines: LEND_ROUND, paymentType: "credit", setup: [OWN_LIMIT(1)] }),
  toRaw("the violation names the stored customer id", { ...toBody(ICE_CHARGE), customerId: toCustomerId(CREDIT).toUpperCase() }, { setup: [OWN_LIMIT(1)] }),
];

const TIERS = [
  toTierStatement({ n: 1, minQty: 5, amount: 2000 }),
  toTierStatement({ n: 2, minQty: 10, amount: 1500 }),
  toTierStatement({ n: 3, type: "wholesale", minQty: 1, amount: 1800 }),
];
const toRoundSale = (qty: number, customer?: number) => ({ customer, lines: [{ product: ROUND, qty }] });

const PRICE_CASES = [
  toSale("a lower tier at its exact quantity", { ...toRoundSale(5), setup: TIERS }),
  toSale("one below the quantity of a tier", { ...toRoundSale(4), setup: TIERS }),
  toSale("the quantity of a tier spread over two products", {
    lines: [
      { product: ROUND, qty: 3 },
      { product: ROUND_BOTTLE, qty: 3 },
    ],
    setup: TIERS,
  }),
  toSale("a tier of the customer type", { ...toRoundSale(1, WHOLESALE), setup: TIERS }),
  toSale("a tier of another customer type", { ...toRoundSale(1, PLAIN), setup: TIERS }),
  toSale("a special price above the base price", { ...toRoundSale(5, PLAIN), setup: [...TIERS, toSpecialStatement({ amount: 3500 })] }),
  toSale("a special price below the base price", { ...toRoundSale(2, PLAIN), setup: [toSpecialStatement({ amount: 1234 })] }),
  toSale("a special price of zero", { ...toRoundSale(2, PLAIN), setup: [toSpecialStatement({ amount: 0 })] }),
  toSale("the special price of another customer", { ...toRoundSale(2, WAIVED), setup: [toSpecialStatement({ amount: 1234 })] }),
  toSale("a special price that was removed", {
    ...toRoundSale(2, PLAIN),
    setup: [toSpecialStatement({ amount: 1234 }), toSpecialStatement({ amount: null, from: NEW_PRICE_TIME })],
  }),
  toSale("a price from exactly now", { ...toRoundSale(2), setup: [toPriceStatement({ product: ROUND, amount: 3100, from: COUNTER_NOW })] }),
  toSale("a price from one millisecond later", { ...toRoundSale(2), setup: [toPriceStatement({ product: ROUND, amount: 3100, from: ONE_MS_LATER })] }),
  toSale("a replayed sale takes the price of its own time", {
    ...toRoundSale(2),
    now: BEFORE_NEW_PRICE,
    setup: [toPriceStatement({ product: ROUND, amount: 3100, from: NEW_PRICE_TIME })],
  }),
  toSale("a product without a price", { lines: [{ product: ICE }, { product: PRICELESS }] }),
  toRaw("a product without a price names the stored id", {
    ...toBody({ lines: [] }),
    lines: [{ ...toLine({ product: PRICELESS }), productId: toStockProductId(PRICELESS).toUpperCase() }],
  }),
];

const FILE = (amount: number, containerType = "round", n = 1) => toDepositEntryStatement({ n, containerType, amount });
const NEGATIVE_FILE = toDepositEntryStatement({ n: 1, amount: 5000, kind: "refunded" });

const MIXED_FILE = [
  FILE(20_000),
  FILE(3000, "slim", 2),
  toDepositEntryStatement({ n: 3, amount: 9000, kind: "waived" }),
  toDepositEntryStatement({ n: 4, amount: 400, kind: "refunded" }),
  toDepositEntryStatement({ n: 5, amount: 50, kind: "forfeited" }),
  toDepositEntryStatement({ n: 6, customer: CREDIT, amount: 77_777 }),
];

const DEPOSIT_CASES = [
  toSale("the deposit is missing", { customer: PLAIN, lines: LEND_ROUND }),
  toSale("the deposit is exact", { customer: PLAIN, lines: LEND_ROUND, deposit: toRoundDeposit(20_000) }),
  toSale("the deposit is one centavo too low", { customer: PLAIN, lines: LEND_ROUND, deposit: toRoundDeposit(19_999) }),
  toSale("the deposit is too high and has another quantity", { customer: PLAIN, lines: LEND_ROUND, deposit: toRoundDeposit(25_001, 9) }),
  toSale("the deposit is paid by e-wallet", {
    customer: PLAIN,
    lines: LEND_ROUND,
    deposit: toDeposit([{ containerType: "round", amount: 20_000 }], "e_wallet"),
  }),
  toSale("the deposit is for another type only", { customer: PLAIN, lines: LEND_ROUND, deposit: toDeposit([{ containerType: "slim", amount: 20_000 }]) }),
  toSale("the deposit has one type twice", {
    customer: PLAIN,
    lines: LEND_ROUND,
    deposit: toDeposit([
      { containerType: "round", amount: 15_000 },
      { containerType: "round", amount: 5000 },
    ]),
  }),
  toSale("the deposit has a line of zero", {
    customer: PLAIN,
    lines: LEND_ROUND,
    deposit: toDeposit([
      { containerType: "slim", amount: 0 },
      { containerType: "round", amount: 20_000 },
    ]),
  }),
  toSale("a deposit without a loan", { customer: PLAIN, lines: [{ product: ICE }], deposit: toRoundDeposit(700) }),
  toSale("a credit sale with a deposit", { customer: CREDIT, lines: LEND_ROUND, paymentType: "credit", deposit: toRoundDeposit(20_000) }),
  toSale("the deposit of two types", {
    customer: PLAIN,
    lines: LEND_BOTH,
    deposit: toDeposit([
      { containerType: "slim", amount: 15_000 },
      { containerType: "round", amount: 20_000 },
    ]),
  }),
  toSale("a file that covers the first type and part of the second", { customer: PLAIN, lines: LEND_BOTH, setup: [FILE(27_000)] }),
  toSale("a file that covers part of the first type", { customer: PLAIN, lines: LEND_BOTH, setup: [FILE(5001, "slim")] }),
  toSale("a file that covers exactly everything", { customer: PLAIN, lines: LEND_BOTH, setup: [FILE(35_000)] }),
  toSale("a file of every kind of entry", { customer: PLAIN, lines: LEND_BOTH, setup: MIXED_FILE }),
  toSale("a deposit for part of several containers rounds the quantity up", {
    customer: PLAIN,
    lines: [{ product: ROUND, qty: 3, borrowed: 3 }],
    setup: [FILE(19_999)],
  }),
  toSale("held containers without a file need a top-up", { customer: PLAIN, lines: LEND_ROUND, deposit: toRoundDeposit(20_000), setup: [toHeld(1, 2)] }),
  toSale("held containers without a file and no loan", { customer: PLAIN, lines: ONE_ROUND, setup: [toHeld(1, 2)] }),
  toSale("held slim containers and a round loan", { customer: PLAIN, lines: LEND_ROUND, setup: [toHeld(1, 2, { containerType: "slim" }), FILE(20_000)] }),
  toSale("a loan that replaces a held container", {
    customer: PLAIN,
    lines: [{ product: ROUND, borrowed: 1, returned: 1 }],
    setup: [toHeld(1, 1), FILE(20_000)],
  }),
  toSale("one type lent and the other returned", {
    customer: PLAIN,
    lines: [
      { product: ROUND, borrowed: 1 },
      { product: SLIM, returned: 1 },
    ],
    setup: [toHeld(1, 1, { containerType: "slim" }), FILE(15_000, "slim")],
  }),
  toSale("a waived customer", { customer: WAIVED, lines: LEND_BOTH }),
  toSale("a waived customer with a deposit", { customer: WAIVED, lines: LEND_ROUND, deposit: toRoundDeposit(100) }),
  toSale("a file below zero raises the deposit", { customer: PLAIN, lines: LEND_ROUND, setup: [NEGATIVE_FILE] }),
  toSale("a file below zero and nothing lent", { customer: PLAIN, lines: ONE_ROUND, setup: [NEGATIVE_FILE] }),
  toSale("a waived customer with a file below zero", {
    customer: WAIVED,
    lines: LEND_ROUND,
    setup: [toDepositEntryStatement({ n: 1, customer: WAIVED, amount: 5000, kind: "refunded" })],
  }),
  toSale("a type with a deposit of zero", { customer: PLAIN, lines: LEND_BOTH, setup: [FREE_ROUND_TYPE] }),
];

const CONTAINER_CASES = [
  toSale("containers only returned", { customer: PLAIN, lines: [{ product: ROUND, returned: 2 }], setup: [toHeld(1, 3)] }),
  toSale("lent and returned on one line", { customer: WAIVED, lines: [{ product: ROUND, qty: 3, borrowed: 2, returned: 1 }] }),
  toSale("two lines of one type", {
    customer: WAIVED,
    lines: [
      { product: ROUND, qty: 2, borrowed: 2 },
      { product: ROUND_BOTTLE, qty: 3, borrowed: 1, returned: 2 },
    ],
  }),
  toSale("two types sent as slim and round, with one product without a container", {
    customer: WAIVED,
    lines: [
      { product: SLIM, qty: 2, borrowed: 1, returned: 2 },
      { product: ICE, qty: 2 },
      { product: ROUND, qty: 4, borrowed: 3, returned: 1 },
    ],
  }),
  toSale("more returned than held", { customer: PLAIN, lines: [{ product: ROUND, returned: 4 }], setup: [toHeld(1, 1)] }),
  toSale("fewer returned than held and nothing lent", { customer: PLAIN, lines: [{ product: ROUND, returned: 1 }], setup: [toHeld(1, 3), FILE(20_000)] }),
  toSale("more returned than sold", { customer: PLAIN, lines: [{ product: ROUND, qty: 1, returned: 5 }], setup: [toHeld(1, 5)] }),
  toSale("a loan of a product without a container", { customer: WAIVED, lines: [{ product: ICE, borrowed: 1 }] }),
  toSale("a return of a product without a container", { customer: WAIVED, lines: [{ product: ICE, returned: 1 }] }),
  toSale("as many lent as sold", { customer: WAIVED, lines: [{ product: ROUND, qty: 2, borrowed: 2 }] }),
  toSale("more lent than sold", { customer: WAIVED, lines: [{ product: ROUND, qty: 2, borrowed: 3 }] }),
];

const toLoan = (qty: number, returned = 0) => [{ product: ROUND, qty, borrowed: qty, returned }];

const STATION_CASES = [
  toSale("all the full containers", { customer: WAIVED, lines: toLoan(5) }),
  toSale("one more than the full containers", { customer: WAIVED, lines: toLoan(6) }),
  toSale("every container of the station", { customer: WAIVED, lines: toLoan(8) }),
  toSale("one more than every container of the station", { customer: WAIVED, lines: toLoan(9) }),
  toSale("the second line is short because of the first", {
    customer: WAIVED,
    lines: [
      { product: ROUND_BOTTLE, qty: 6, borrowed: 6 },
      { product: ROUND, qty: 3, borrowed: 3 },
    ],
  }),
  toSale("both types are short", {
    customer: WAIVED,
    lines: [
      { product: SLIM, qty: 7, borrowed: 7 },
      { product: ROUND, qty: 9, borrowed: 9 },
    ],
  }),
  toSale("the returned containers make the loan possible", { customer: WAIVED, lines: toLoan(9, 1) }),
  toSale("the containers a later line returns come too late", {
    customer: WAIVED,
    lines: [
      { product: ROUND, qty: 9, borrowed: 9 },
      { product: ROUND_BOTTLE, returned: 1 },
    ],
  }),
  toSale("the containers an earlier line returned are there", {
    customer: WAIVED,
    lines: [
      { product: ROUND_BOTTLE, returned: 1 },
      { product: ROUND, qty: 9, borrowed: 9 },
    ],
  }),
  toSale("containers at customers are not at the station", { customer: WAIVED, lines: toLoan(8), setup: [toHeld(1, 1)] }),
];

const CUSTOMER_CASES = [
  toSale("no customer on credit", { lines: ONE_ROUND, paymentType: "credit" }),
  toSale("no customer with a deposit", { lines: ONE_ROUND, deposit: toRoundDeposit(1) }),
  toSale("no customer and a loan", { lines: LEND_ROUND }),
  toSale("no customer and a return", { lines: [{ product: ROUND }, { product: SLIM, returned: 1 }] }),
  toRaw("an unknown customer", { ...toBody({ lines: ONE_ROUND }), customerId: UNKNOWN_CUSTOMER_ID }),
  toRaw("a customer id in capitals", { ...toBody({ lines: ONE_ROUND }), customerId: toCustomerId(PLAIN).toUpperCase() }),
  toRaw(
    "a pending customer",
    { ...toBody({ lines: ONE_ROUND }), customerId: toCustomerId(8) },
    { setup: [toCustomerStatement({ n: 8, firstName: " Pen ", status: "pending" })] }
  ),
];

const USAGE = [
  toUsageStatement({ product: ROUND, consumable: 2, qty: 0.333 }),
  toUsageStatement({ product: ROUND, consumable: 3, qty: 0.015 }),
  toUsageStatement({ product: SLIM, consumable: 2, qty: 1.25 }),
  toUsageStatement({ product: ICE, consumable: 2, qty: 0 }),
  toUsageStatement({ product: ROUND_BOTTLE, consumable: 3, qty: 2 }),
];

const STOCK_CASES = [
  toSale("supplies with decimals over two lines", {
    lines: [
      { product: SLIM, qty: 3 },
      { product: ROUND, qty: 7 },
      { product: ICE, qty: 2 },
    ],
    setup: [...USAGE, toStockEntryStatement({ n: 1, consumable: 1, qty: 100 })],
  }),
  toSale("stock that goes below zero", { lines: [{ product: ROUND, qty: 5 }], setup: [toStockEntryStatement({ n: 1, consumable: 1, qty: 2 })] }),
];

const TWICE: TJson = [toLine({ product: ROUND }), toLine({ product: ROUND, qty: 2 })];
const UNKNOWN_LINE: TJsonObject = { ...toLine({ product: ROUND }), productId: UNKNOWN_PRODUCT_ID };

const PRODUCT_CASES = [
  toRaw("one product twice", { lines: TWICE, paymentType: "cash" }),
  toRaw("one product in two letter cases", {
    lines: [toLine({ product: ROUND }), { ...toLine({ product: ROUND, qty: 2 }), productId: toStockProductId(ROUND).toUpperCase() }],
    paymentType: "cash",
  }),
  toRaw("an unknown product in capitals", { lines: [{ ...UNKNOWN_LINE, productId: UNKNOWN_PRODUCT_ID.toUpperCase() }], paymentType: "cash" }),
  toSale("an inactive product", { lines: [{ product: INACTIVE }] }),
  toSale("names sorted by letter and not by byte", {
    lines: [{ product: SLIM }, { product: ROUND_BOTTLE }, { product: ROUND }, { product: ICE }],
  }),
  toSale("two products of one name", {
    lines: [{ product: 9 }, { product: 8 }],
    setup: [8, 9].flatMap((n) => [toStockProductStatement({ n, name: "Same" }), toPriceStatement({ product: n, amount: n })]),
  }),
];

const ORDER_CASES = [
  toSale("a bad second line before the missing price of the first", {
    customer: WAIVED,
    lines: [{ product: PRICELESS }, { product: ROUND, borrowed: 2 }],
  }),
  toRaw("a missing price before an unknown customer", { ...toBody({ lines: [{ product: PRICELESS }] }), customerId: UNKNOWN_CUSTOMER_ID }),
  toSale("a missing price before a missing customer", { lines: [{ product: PRICELESS }], paymentType: "credit" }),
  toRaw("an unknown customer before the credit check", { ...toBody({ lines: LEND_ROUND, paymentType: "credit" }), customerId: UNKNOWN_CUSTOMER_ID }),
  toRaw("one unknown product twice", { lines: [UNKNOWN_LINE, UNKNOWN_LINE], paymentType: "cash" }),
  toSale("a loan of a product without a container before the quantity", { customer: WAIVED, lines: [{ product: ICE, borrowed: 2 }] }),
  toSale("the missing deposit before the short station", { customer: PLAIN, lines: toLoan(9) }),
  toRaw("an unknown product after a bad first line", { ...toBody({ lines: [] }), lines: [toLine({ product: ROUND, borrowed: 2 }), UNKNOWN_LINE] }),
];

const GOOD = toBody({ customer: PLAIN, lines: ONE_ROUND, deposit: toRoundDeposit(1) });
const ONE_LINE = toLine({ product: ROUND });
const ONE_DEPOSIT_LINE: TJsonObject = { containerType: "round", qty: 1, amount: 1 };

const without = (body: TJsonObject, key: string): TJsonObject => Object.fromEntries(Object.entries(body).filter(([name]) => name !== key));

const toFieldCases = (field: string, values: readonly (readonly [string, TJson])[]) =>
  values.map(([name, value]) => toRaw(`${field} ${name}`, { ...GOOD, [field]: value }));

const BODY_CASES = [
  ...BAD_BODIES.map(([name, body]) => toRaw(name, body)),
  toRaw("no lines", without(GOOD, "lines")),
  toRaw("no payment type", without(GOOD, "paymentType")),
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
    ["with a line without a product", [without(ONE_LINE, "productId")]],
    ["with a bad product id", [{ ...ONE_LINE, productId: "product" }]],
    ["with a quantity of zero", [{ ...ONE_LINE, qty: 0 }]],
    ["with a fraction quantity", [{ ...ONE_LINE, qty: 1.5 }]],
    ["with a text quantity", [{ ...ONE_LINE, qty: "1" }]],
    ["without a quantity", [without(ONE_LINE, "qty")]],
    ["with a negative loan", [{ ...ONE_LINE, borrowed: -1 }]],
    ["without a loan", [without(ONE_LINE, "borrowed")]],
    ["with a negative return", [{ ...ONE_LINE, returned: -1 }]],
    ["without a return", [without(ONE_LINE, "returned")]],
    ["with a bad second line", [ONE_LINE, { ...ONE_LINE, qty: null }]],
  ]),
  ...toFieldCases("paymentType", [
    ["as null", null],
    ["as an unknown text", "check"],
    ["as a number", 1],
  ]),
  ...toFieldCases("deposit", [
    ["as null", null],
    ["as an empty object", {}],
    ["as a list", []],
    ["without a method", { lines: [ONE_DEPOSIT_LINE] }],
    ["on credit", { method: "credit", lines: [ONE_DEPOSIT_LINE] }],
    ["without lines", { method: "cash" }],
    ["with no line", { method: "cash", lines: [] }],
    ["with an unknown type", { method: "cash", lines: [{ ...ONE_DEPOSIT_LINE, containerType: "jug" }] }],
    ["with a quantity of zero", { method: "cash", lines: [{ ...ONE_DEPOSIT_LINE, qty: 0 }] }],
    ["with a negative amount", { method: "cash", lines: [{ ...ONE_DEPOSIT_LINE, amount: -1 }] }],
    ["with an amount above the limit", { method: "cash", lines: [{ ...ONE_DEPOSIT_LINE, amount: 2_147_483_648 }] }],
    ["with a fraction amount", { method: "cash", lines: [{ ...ONE_DEPOSIT_LINE, amount: 0.5 }] }],
  ]),
  toRaw("a bad customer id and bad lines", { ...GOOD, customerId: "customer", lines: [] }),
  toRaw("bad lines and a bad payment type", { ...GOOD, lines: [], paymentType: "check" }),
  toRaw("a bad payment type and a bad deposit", { ...GOOD, paymentType: "check", deposit: {} }),
];

const AS_HOLDER = { actorId: WASHER_ID, workspace: "cashier" };

const ACCESS_CASES = [
  toSale("an employee with only sales.counter", {
    customer: PLAIN,
    lines: LEND_ROUND,
    deposit: toRoundDeposit(20_000),
    actor: AS_HOLDER,
    setup: [...toHolderStatements(["sales.counter"]), toDrawerSessionStatement({ n: 3, cashierId: WASHER_ID })],
  }),
];

const JUG_GOODS = [
  ADD_JUG_TYPE,
  toStockProductStatement({ n: JUG, name: "Jug water" }),
  `update public.products set container_type = 'jug' where id = '${toStockProductId(JUG)}'`,
  toPriceStatement({ product: JUG, amount: 1000 }),
  toStationStockStatement({ n: 9, containerType: "jug", qty: 2 }),
];
const SLIM_DEPOSIT = { customer: PLAIN, lines: [{ product: ICE }], deposit: toDeposit([{ containerType: "slim", amount: 1 }]), setup: [DELETE_SLIM_TYPE] };

const STORED_CASES = [
  toSale("a third container type", { customer: WAIVED, lines: [{ product: JUG, qty: 2, borrowed: 2, returned: 1 }], setup: JUG_GOODS }),
  toSale("a third container type that needs a deposit", { customer: PLAIN, lines: [{ product: JUG, borrowed: 1 }], setup: JUG_GOODS }),
  toSale("a third container type that is only held", {
    customer: PLAIN,
    lines: LEND_ROUND,
    deposit: toRoundDeposit(21_000),
    setup: [...JUG_GOODS, toHeld(1, 2, { containerType: "jug" })],
  }),
  toSale("a deposit for a type that has no row", SLIM_DEPOSIT),
  toSale("a loan of a type that has no row", { customer: WAIVED, lines: [{ product: SLIM, borrowed: 1 }], setup: [DELETE_SLIM_TYPE] }),
  toSale("a return of a type that has no row", { customer: WAIVED, lines: [{ product: SLIM, returned: 1 }], setup: [DELETE_SLIM_TYPE] }),
];

const SHARED = [
  ...MONEY,
  ...CREDIT_CASES,
  ...PRICE_CASES,
  ...DEPOSIT_CASES,
  ...CONTAINER_CASES,
  ...STATION_CASES,
  ...CUSTOMER_CASES,
  ...STOCK_CASES,
  ...PRODUCT_CASES,
  ...ORDER_CASES,
  ...BODY_CASES,
  ...ACCESS_CASES,
  ...STORED_CASES,
];

const MILLION = 1_000_000;
const CLOSED_DRAWER = `update public.drawer_sessions set closed_at = '${SETUP_TIME}'`;

const QUOTE_CASES = [
  ...SHARED,
  toSale("a deposit method with deposit lines", { customer: PLAIN, lines: LEND_BOTH, depositMethod: "cash" }),
  toSale("a deposit method with no deposit lines", { customer: PLAIN, lines: LEND_ROUND, depositMethod: "e_wallet", setup: [FILE(20_000)] }),
  toSale("a deposit method beside a deposit that is too low", { customer: PLAIN, lines: LEND_ROUND, deposit: toRoundDeposit(1), depositMethod: "cash" }),
  toSale("a deposit method without a customer", { lines: ONE_ROUND, depositMethod: "cash" }),
  toSale("a deposit method does not hide the credit check", { customer: PLAIN, lines: LEND_ROUND, paymentType: "credit", depositMethod: "cash" }),
  toRaw("a null deposit method", { ...GOOD, depositMethod: null }),
  toRaw("an unknown deposit method", { ...GOOD, depositMethod: "credit" }),
  toRaw("a bad deposit and a bad deposit method", { ...GOOD, deposit: {}, depositMethod: "credit" }),
  toSale("sums above the integer limit", {
    customer: PLAIN,
    lines: [
      { product: ROUND, qty: MILLION, borrowed: MILLION },
      { product: SLIM, qty: MILLION, borrowed: MILLION },
    ],
  }),
  toSale("a quote without an open drawer", { lines: ONE_ROUND, setup: [CLOSED_DRAWER] }),
];

const CREATE_CASES = [
  ...SHARED,
  toSale("no open drawer", { lines: ONE_ROUND, setup: [CLOSED_DRAWER] }),
  toSale("only the drawer of another cashier is open", {
    lines: ONE_ROUND,
    setup: [`update public.drawer_sessions set closed_at = '${SETUP_TIME}' where id = '${toDrawerSessionId(1)}'`],
  }),
  toRaw("no open drawer before a repeated product", { lines: TWICE, paymentType: "cash" }, { setup: [CLOSED_DRAWER] }),
  toRaw("a bad body before the closed drawer", { lines: [], paymentType: "cash" }, { setup: [CLOSED_DRAWER] }),
];

const toCall = (fn: string, args: TJsonObject, actor = AS_CASHIER): TRaceCall => ({ fn, args, now: COUNTER_NOW, ...actor });

const OTHER_CASHIER = { ...AS_OWNER, workspace: "cashier" };

const toCreateCall = (sale: TSaleOptions, actor = AS_CASHIER) => toCall("create_walk_in_sale", { body: toBody(sale) }, actor);

const toQuoteCall = (sale: TSaleOptions, actor = OTHER_CASHIER) => toCall("quote_walk_in_sale", { body: toBody(sale) }, actor);

const LIMITED = [...GOODS, CLEAR_LIMIT, toLimitStatement(20_000)];
const ON_FILE = [...GOODS, FILE(20_000)];
const LEND_TO_PLAIN = { customer: PLAIN, lines: LEND_ROUND };
const PAID_LOAN = { ...LEND_TO_PLAIN, deposit: toRoundDeposit(20_000) };

const CLOSE_CALL = toCall("close_drawer", { body: { countedCash: 23_000 } });
const SPECIAL_CALL = toCall("set_customer_price", { customer_id: toCustomerId(PLAIN), body: { productId: toStockProductId(ROUND), amount: 2000 } }, AS_OWNER);
const CREDIT_OFF_CALL = toCall("set_customer_credit", { id: toCustomerId(CREDIT), body: { enabled: false, limitOverride: null } }, AS_OWNER);
const WAIVE_CALL = toCall("set_customer_deposit_waiver", { id: toCustomerId(PLAIN), body: { waived: true } }, AS_OWNER);
const DEPOSIT_AMOUNT_CALL = toCall("update_container_type", { code: "round", body: { depositAmount: 30_000 } }, AS_OWNER);

const COUNT_CALL = toCall(
  "create_counts",
  {
    body: {
      counts: [
        { containerType: "round", full: 1, empty: 1 },
        { containerType: "slim", full: 1, empty: 1 },
      ],
    },
  },
  OTHER_CASHIER
);

const CREATE_RACES = [
  { name: "two credit sales pass the limit together", setup: LIMITED, first: toCreateCall(ICE_CHARGE), second: toCreateCall(ICE_CHARGE, OTHER_CASHIER) },
  { name: "two loans on one deposit", setup: ON_FILE, first: toCreateCall(LEND_TO_PLAIN), second: toCreateCall(LEND_TO_PLAIN, OTHER_CASHIER) },
  {
    name: "two cashiers lend the last containers of one type",
    setup: GOODS,
    first: toCreateCall({ customer: WAIVED, lines: toLoan(6) }),
    second: toCreateCall({ customer: PLAIN, lines: toLoan(3), deposit: toRoundDeposit(60_000) }, OTHER_CASHIER),
  },
  { name: "one cashier sends the same sale twice", setup: GOODS, first: toCreateCall(PAID_LOAN), second: toCreateCall(PAID_LOAN) },
  { name: "a sale before its drawer closes", setup: GOODS, first: toCreateCall(PAID_LOAN), second: CLOSE_CALL },
  { name: "a drawer closes before a sale", setup: GOODS, first: CLOSE_CALL, second: toCreateCall(PAID_LOAN) },
  { name: "a price for the customer before a sale", setup: GOODS, first: SPECIAL_CALL, second: toCreateCall({ customer: PLAIN, lines: ONE_ROUND }) },
  { name: "a sale before a price for the customer", setup: GOODS, first: toCreateCall({ customer: PLAIN, lines: ONE_ROUND }), second: SPECIAL_CALL },
  { name: "credit is taken away before a sale", setup: GOODS, first: CREDIT_OFF_CALL, second: toCreateCall(ICE_CHARGE) },
  { name: "the deposit is waived before a sale", setup: GOODS, first: WAIVE_CALL, second: toCreateCall(LEND_TO_PLAIN) },
  { name: "the deposit amount rises before a sale", setup: GOODS, first: DEPOSIT_AMOUNT_CALL, second: toCreateCall(PAID_LOAN) },
  { name: "a sale before the deposit amount rises", setup: GOODS, first: toCreateCall(PAID_LOAN), second: DEPOSIT_AMOUNT_CALL },
  { name: "a count before a sale", setup: GOODS, first: COUNT_CALL, second: toCreateCall(PAID_LOAN) },
  { name: "a sale before a count", setup: GOODS, first: toCreateCall(PAID_LOAN), second: COUNT_CALL },
];

const QUOTE_RACES = [
  { name: "a sale before a quote", setup: LIMITED, first: toCreateCall(ICE_CHARGE), second: toQuoteCall(ICE_CHARGE) },
  { name: "a quote before a sale", setup: LIMITED, first: toQuoteCall(ICE_CHARGE), second: toCreateCall(ICE_CHARGE) },
];

export const walkInSaleCases: TCasesByFunction = {
  quote_walk_in_sale: { ...rpcContract.quote_walk_in_sale, cases: QUOTE_CASES.map(toCase), races: QUOTE_RACES },
  create_walk_in_sale: { ...rpcContract.create_walk_in_sale, cases: CREATE_CASES.map(toCase), races: CREATE_RACES },
};
