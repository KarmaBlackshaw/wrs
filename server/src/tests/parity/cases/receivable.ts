import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TWrittenCase } from "../types.ts";
import { AGING_LIMITS } from "./support/agingLimits.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OTHER_CASHIER } from "./support/asOtherCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { BAD_BODIES } from "./support/badBodies.ts";
import { COUNTER_NOW } from "./support/counterNow.ts";
import { CREDIT_SALE_BODY } from "./support/creditSaleBody.ts";
import { CREDIT_SALE_SHELF } from "./support/creditSaleShelf.ts";
import { EVERY_MONEY_SOURCE } from "./support/everyMoneySource.ts";
import { BEFORE_MANILA_MIDNIGHT, MANILA_MIDNIGHT } from "./support/manilaMidnight.ts";
import { MONEY_SHELF } from "./support/moneyShelf.ts";
import { OWED_AT_LIMIT } from "./support/owedAtLimit.ts";
import { OWED_SHELF } from "./support/owedShelf.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toAdjustmentBody } from "./support/toAdjustmentBody.ts";
import { toAdjustmentId } from "./support/toAdjustmentId.ts";
import { toAdjustmentStatement } from "./support/toAdjustmentStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryId } from "./support/toDeliveryId.ts";
import { toDeliveryLineStatement } from "./support/toDeliveryLineStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toMoneyCall } from "./support/toMoneyCall.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toPaymentBody } from "./support/toPaymentBody.ts";
import { toPaymentId } from "./support/toPaymentId.ts";
import { toPaymentStatement } from "./support/toPaymentStatement.ts";
import { toPaymentWriteCases } from "./support/toPaymentWriteCases.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";
import { toSaleLineStatement } from "./support/toSaleLineStatement.ts";
import { toSaleStatement } from "./support/toSaleStatement.ts";
import { toSearchCases } from "./support/toSearchCases.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toStockProductStatement } from "./support/toStockProductStatement.ts";
import { toWithoutKey } from "./support/toWithoutKey.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor; now?: string };
type TIdCaseOptions = TCaseOptions & { id?: TJson };

const UNKNOWN_CUSTOMER = toCustomerId(999);
const CLOSED_DRAWERS = `update public.drawer_sessions set closed_at = '${COUNTER_NOW}'`;
const CLEAR_LIMIT = "delete from public.settings where key = 'customer.creditLimit'";
const LIMIT = toSettingStatement({ key: "customer.creditLimit", value: 5000, effectiveFrom: SETUP_TIME });

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = COUNTER_NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup: [...MONEY_SHELF, ...setup],
  now,
  ...actor,
});

const toBodyCase = (name: string, body: TJson, { setup = OWED_SHELF, actor = AS_OWNER }: TCaseOptions = {}) => toCase(name, { body }, { setup, actor });

const toWriteAccessCases = (body: TJsonObject) =>
  toPermissionAccessCases({
    permissions: ["receivables.manage"],
    call: (name, { actor, setup = [] }) => toBodyCase(name, body, { actor, setup: [...OWED_SHELF, ...setup] }),
  });

const PAYMENT_CASES = [
  ...toPaymentWriteCases({ toCase: (name, body, setup) => toBodyCase(name, body, { setup }) }),
  toBodyCase("no open drawer is needed", toPaymentBody(), { setup: [...OWED_SHELF, CLOSED_DRAWERS] }),
  toBodyCase("a trip id is not read when the amount is too high", toPaymentBody({ amount: 1001, tripId: "trip" })),
  toBodyCase("a trip id is not read for an unknown customer", toPaymentBody({ customerId: UNKNOWN_CUSTOMER, tripId: null })),
  ...toWriteAccessCases(toPaymentBody()),
];

const EVERY_BALANCE = 3645;

const toOwedCase = (name: string, changes: TJsonObject, setup: readonly string[] = []) =>
  toBodyCase(name, toAdjustmentBody(changes), { setup: [...OWED_SHELF, ...setup] });

const toUsed = (customer = 1) => toAdjustmentStatement({ n: 1, customer, amount: 5 });

const REASONS: readonly (readonly [string, TJson])[] = [
  ["a reason with spaces around it", "  Wrong charge  "],
  ["a reason with a line break and a no-break space around it", "\n\u00a0Wrong charge\u00a0\t"],
  ["a reason with quotes and a percent sign", "It's 100% \\ wrong"],
  ["a reason of 255 characters", "a".repeat(255)],
  ["a reason of 255 characters with spaces around it", `  ${"a".repeat(255)}  `],
  ["a reason of 256 characters", "a".repeat(256)],
  ["a reason of 255 emoji", "😀".repeat(255)],
  ["a reason of 256 emoji", "😀".repeat(256)],
  ["an empty reason", ""],
  ["a reason of only spaces", "   "],
  ["a reason of only a byte order mark", "\ufeff"],
  ["a null reason", null],
  ["a number as the reason", 5],
];

const ADJUSTMENT_FIELDS: readonly (readonly [string, string, TJson])[] = [
  ["id", "a null id", null],
  ["id", "a number as the id", 5],
  ["id", "an id that is no uuid", "adjustment"],
  ["customerId", "a null customer id", null],
  ["customerId", "a customer id that is no uuid", "customer"],
  ["amount", "a null amount", null],
  ["amount", "an amount of zero", 0],
  ["amount", "an amount with a fraction", -1.5],
  ["amount", "an amount as text", "-400"],
  ["amount", "an amount below the lowest", -2_147_483_648],
  ["amount", "an amount above the highest", 2_147_483_648],
];

const ADJUSTMENT_CASES = [
  toOwedCase("a lower balance", {}),
  toOwedCase("a higher balance", { amount: 300 }),
  toOwedCase("down to exactly zero", { amount: -1000 }),
  toOwedCase("one below zero", { amount: -1001 }),
  toBodyCase("a lowering for a customer who owes nothing", toAdjustmentBody({ amount: -1 }), { setup: [] }),
  toBodyCase("a lowering for a customer who owes less than nothing", toAdjustmentBody({ amount: -1 }), {
    setup: [toPaymentStatement({ n: 1, amount: 300 })],
  }),
  toBodyCase("a raise for a customer without credit or debt", toAdjustmentBody({ amount: 300 }), { setup: [] }),
  toOwedCase("a raise above the credit limit", { amount: 9000 }, [CLEAR_LIMIT, LIMIT]),
  toOwedCase("the highest raise", { amount: 2_147_483_647 }),
  toOwedCase("the lowest amount for a small balance", { amount: -2_147_483_647 }),
  toBodyCase("the whole balance of every source", toAdjustmentBody({ amount: -EVERY_BALANCE }), { setup: EVERY_MONEY_SOURCE }),
  toBodyCase("one more than the balance of every source", toAdjustmentBody({ amount: -EVERY_BALANCE - 1 }), { setup: EVERY_MONEY_SOURCE }),
  toOwedCase("with an id", { id: toAdjustmentId(50) }),
  toOwedCase("with the ids in capitals", { id: toAdjustmentId(50).toUpperCase(), customerId: toCustomerId(1).toUpperCase() }),
  toOwedCase("too low with the customer id in capitals", { customerId: toCustomerId(1).toUpperCase(), amount: -1001 }),
  toOwedCase("an id that is used", { id: toAdjustmentId(1) }, [toUsed()]),
  toOwedCase("a raise with an id that is used", { id: toAdjustmentId(1), amount: 300 }, [toUsed()]),
  toOwedCase("the id of an adjustment of another customer", { id: toAdjustmentId(1) }, [toUsed(2)]),
  toOwedCase("a used id when the rest is too small", { id: toAdjustmentId(1), amount: -1006 }, [toUsed()]),
  toOwedCase("an unknown customer", { customerId: UNKNOWN_CUSTOMER }),
  ...BAD_BODIES.map(([name, body]) => toBodyCase(name, body)),
  ...ADJUSTMENT_FIELDS.map(([key, name, value]) => toOwedCase(name, { [key]: value })),
  ...REASONS.map(([name, reason]) => toOwedCase(name, { reason })),
  ...["customerId", "amount", "reason"].map((key) => toBodyCase(`a body without ${key}`, toWithoutKey(toAdjustmentBody(), key))),
  toOwedCase("a bad id and a bad customer id", { id: "adjustment", customerId: "customer" }),
  toOwedCase("a bad customer id and a bad amount", { customerId: "customer", amount: 0 }),
  toOwedCase("a bad amount and a bad reason", { amount: 0, reason: "" }),
  toOwedCase("a bad reason and an unknown customer", { customerId: UNKNOWN_CUSTOMER, reason: "" }),
  ...toWriteAccessCases(toAdjustmentBody()),
];

const toPayCall = (changes: TJsonObject = {}) => toMoneyCall({ fn: "record_receivable_payment", body: toPaymentBody(changes), actor: AS_OWNER });
const toAdjustCall = (changes: TJsonObject = {}) => toMoneyCall({ fn: "create_credit_adjustment", body: toAdjustmentBody(changes), actor: AS_OWNER });
const SALE = toMoneyCall({ fn: "create_walk_in_sale", body: CREDIT_SALE_BODY, actor: AS_CASHIER });
const COUNTER_PAYMENT = toMoneyCall({ fn: "create_payment", body: toPaymentBody({ amount: 600 }), actor: AS_OTHER_CASHIER });

const OWED = [...MONEY_SHELF, ...OWED_SHELF];
const NOTHING_OWED = [...MONEY_SHELF, ...CREDIT_SALE_SHELF];

const PAYMENT_RACES = [
  { name: "two owner payments of the same balance", setup: OWED, first: toPayCall({ amount: 600 }), second: toPayCall({ amount: 600 }) },
  { name: "a counter payment before an owner payment", setup: OWED, first: COUNTER_PAYMENT, second: toPayCall({ amount: 600 }) },
  { name: "an owner payment before an adjustment", setup: OWED, first: toPayCall({ amount: 1000 }), second: toAdjustCall({ amount: -1000 }) },
  { name: "an adjustment before an owner payment", setup: OWED, first: toAdjustCall({ amount: -1000 }), second: toPayCall({ amount: 1000 }) },
  { name: "a credit sale before an owner payment", setup: NOTHING_OWED, first: SALE, second: toPayCall({ amount: 500 }) },
  { name: "an owner payment before a credit sale at the limit", setup: [...NOTHING_OWED, OWED_AT_LIMIT], first: toPayCall({ amount: 500 }), second: SALE },
  {
    name: "two owner payments with one id for two customers",
    setup: OWED,
    first: toPayCall({ id: toPaymentId(50) }),
    second: toPayCall({ id: toPaymentId(50), customerId: toCustomerId(2) }),
  },
];

const ADJUSTMENT_RACES = [
  { name: "two lowerings of the same balance", setup: OWED, first: toAdjustCall({ amount: -600 }), second: toAdjustCall({ amount: -600 }) },
  { name: "a raise before a lowering of the raised balance", setup: OWED, first: toAdjustCall({ amount: 500 }), second: toAdjustCall({ amount: -1500 }) },
  { name: "a payment before a lowering of the same balance", setup: OWED, first: toPayCall({ amount: 600 }), second: toAdjustCall({ amount: -600 }) },
  { name: "a lowering before a payment of the same balance", setup: OWED, first: toAdjustCall({ amount: -600 }), second: toPayCall({ amount: 600 }) },
  { name: "a credit sale before a lowering", setup: NOTHING_OWED, first: SALE, second: toAdjustCall({ amount: -500 }) },
  { name: "a lowering before a credit sale at the limit", setup: [...NOTHING_OWED, OWED_AT_LIMIT], first: toAdjustCall({ amount: -500 }), second: SALE },
  {
    name: "two adjustments with one id for two customers",
    setup: OWED,
    first: toAdjustCall({ id: toAdjustmentId(50) }),
    second: toAdjustCall({ id: toAdjustmentId(50), customerId: toCustomerId(2) }),
  },
];

const toReadAccessCases = (call: (name: string, options: TCaseOptions) => TWrittenCase, setup: readonly string[]) =>
  toPermissionAccessCases({
    permissions: ["receivables.view"],
    call: (name, options) => call(name, { actor: options.actor, setup: [...setup, ...(options.setup ?? [])] }),
  });

const toCharge = (n: number, customer: number, at: string, amount: number) => toDeliveryStatement({ n, customer, at, amount });

const toDebtor = (n: number, amount: number, changes: Omit<Parameters<typeof toCustomerStatement>[0], "n"> = {}) => [
  toCustomerStatement({ n, ...changes }),
  toCharge(n, n, "2026-06-10T00:00:00.000Z", amount),
];

const SEARCHED = [
  ...toDebtor(11, 900, { firstName: "Maria", lastName: "Niño", phone: "09171112222" }),
  ...toDebtor(12, 800, { firstName: "Pure", lastName: "100% Water" }),
  ...toDebtor(13, 700, { firstName: "Under", lastName: "Score_Lee" }),
  ...toDebtor(14, 600, { firstName: "Back", lastName: "Sla\\sh" }),
  ...toDebtor(15, 500, { firstName: "  ana  maria ", lastName: " de la  Cruz " }),
];

const EQUAL_BALANCES = [13, 11, 14, 12].flatMap((n) => toDebtor(n, 500));

const MANY = Array.from({ length: 27 }, (_, index) => toDebtor(index + 11, 100 + (index % 5))).flat();

const SPREAD = [
  ...toDebtor(11, 1),
  toCharge(21, 11, "2026-06-14T00:00:00.000Z", 10_000),
  toCharge(22, 11, "2026-06-03T00:00:00.000Z", 2000),
  toCharge(23, 11, "2026-05-25T00:00:00.000Z", 300),
  toCharge(24, 11, "2026-04-01T00:00:00.000Z", 40),
  toCharge(25, 11, "2026-03-01T00:00:00.000Z", 5),
  toPaymentStatement({ n: 1, customer: 11, amount: 25, at: "2026-06-12T00:00:00.000Z" }),
  toAdjustmentStatement({ n: 1, customer: 11, amount: -7, at: "2026-06-12T00:00:00.000Z" }),
  toAdjustmentStatement({ n: 2, customer: 11, amount: 600, at: "2026-05-20T00:00:00.000Z" }),
];

const LAST_PAYMENT = [
  ...toDebtor(11, 1000),
  toPaymentStatement({ n: 1, customer: 11, amount: 10, at: "2026-06-11T00:00:00.000Z" }),
  toPaymentStatement({ n: 2, customer: 11, amount: 20, at: "2026-06-12T00:00:00.000Z" }),
  toPaymentStatement({ n: 3, customer: 11, amount: 30, at: "2026-06-13T00:00:00.000Z", isVoided: true }),
  toAdjustmentStatement({ n: 1, customer: 11, amount: -5, at: "2026-06-14T00:00:00.000Z" }),
];

const NOT_OWING = [
  ...toDebtor(11, 100),
  toPaymentStatement({ n: 1, customer: 11, amount: 100 }),
  toCustomerStatement({ n: 12 }),
  toPaymentStatement({ n: 2, customer: 12, amount: 300 }),
  ...toDebtor(13, 7),
];

const LARGE = [...toDebtor(11, 2_000_000_000), toCharge(31, 11, "2026-06-10T00:00:00.000Z", 2_000_000_000), ...toDebtor(12, 2_000_000_000)];

const LIMITS_OF_CUSTOMERS = [CLEAR_LIMIT, LIMIT, ...toDebtor(11, 100, { creditLimit: 0 }), ...toDebtor(12, 200, { creditLimit: 900 }), ...toDebtor(13, 300)];

const toListCase = (name: string, query: TJson, { setup = SPREAD, actor = AS_OWNER, now = COUNTER_NOW }: TCaseOptions = {}) =>
  toCase(name, { query }, { setup, actor, now });

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 917 }).map((written) => ({ ...written, setup: [...MONEY_SHELF, ...SEARCHED], now: COUNTER_NOW })),
  toListCase("one customer in every bucket, partly paid", {}),
  toListCase("every source of a balance", {}, { setup: EVERY_MONEY_SOURCE }),
  toListCase("nobody owes", {}, { setup: [] }),
  toListCase("paid and overpaid customers are left out", {}, { setup: NOT_OWING }),
  toListCase("the newest payment is voided and an adjustment is newer", {}, { setup: LAST_PAYMENT }),
  toListCase("each bucket at its limits", {}, { setup: AGING_LIMITS }),
  toListCase("each bucket when today starts in Manila", {}, { setup: AGING_LIMITS, now: MANILA_MIDNIGHT }),
  toListCase("each bucket just before today starts in Manila", {}, { setup: AGING_LIMITS, now: BEFORE_MANILA_MIDNIGHT }),
  ...["current", "7", "15", "30+"].map((aging) => toListCase(`only the bucket ${aging}`, { aging }, { setup: AGING_LIMITS })),
  toListCase("a filter keeps the totals of everyone", { aging: "7", pageSize: 1 }, { setup: AGING_LIMITS }),
  toListCase("a search keeps the totals of everyone", { q: "nothing matches this" }, { setup: AGING_LIMITS }),
  toListCase("a filter and a search together", { aging: "current", q: "niño" }, { setup: SEARCHED }),
  toListCase("the second page", { page: 2, pageSize: 2 }, { setup: AGING_LIMITS }),
  toListCase("equal balances by id", {}, { setup: EQUAL_BALANCES }),
  toListCase("the second page of equal balances", { page: 2, pageSize: 3 }, { setup: EQUAL_BALANCES }),
  toListCase("more customers than a page", {}, { setup: MANY }),
  toListCase("the second page of more customers", { page: 2 }, { setup: MANY }),
  toListCase("limits of the customer and of the setting", {}, { setup: LIMITS_OF_CUSTOMERS }),
  toListCase("no credit limit at all", {}, { setup: [CLEAR_LIMIT, ...toDebtor(11, 100)] }),
  toListCase("sums above the integer limit", {}, { setup: LARGE }),
  ...toSearchCases({ setup: [...MONEY_SHELF, ...SEARCHED] }).map((written) => ({ ...written, now: COUNTER_NOW })),
  toListCase("search by phone", { q: "1112" }, { setup: SEARCHED }),
  toListCase("search across first and last name", { q: "ria ni" }, { setup: SEARCHED }),
  toListCase("search across the space of a name with spaces around", { q: "maria   de" }, { setup: SEARCHED }),
  toListCase("search of only spaces keeps everyone", { q: "   " }, { setup: SEARCHED }),
  toListCase("an empty aging", { aging: "" }),
  toListCase("a null aging", { aging: null }),
  toListCase("an unknown aging", { aging: "30" }),
  toListCase("aging as a number", { aging: 15 }),
  toListCase("a bad page and pageSize", { page: 0, pageSize: 0 }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and aging", { q: "a".repeat(101), aging: "x" }),
  ...toReadAccessCases((name, options) => toListCase(name, {}, options), SPREAD),
];

const ROUND = 1;
const ICE = 2;
const BOTTLE = 3;
const ALPHA = 4;

const PRODUCTS = [
  toStockProductStatement({ n: ROUND, name: "Round water" }),
  toStockProductStatement({ n: ICE, name: "ice" }),
  toStockProductStatement({ n: BOTTLE, name: "Ñandu bottle" }),
  toStockProductStatement({ n: ALPHA, name: "alpha" }),
];

const LINES = [
  ...PRODUCTS,
  ...[ROUND, ICE, BOTTLE, ALPHA].map((product) => toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(product), qty: product })),
  toDeliveryLineStatement({ delivery: 6, productId: toStockProductId(ICE), qty: 9 }),
  ...[ROUND, ALPHA].map((product) => toSaleLineStatement({ sale: 1, productId: toStockProductId(product), qty: product })),
  toSaleLineStatement({ sale: 7, productId: toStockProductId(ICE), qty: 9 }),
];

const LEDGER = [...EVERY_MONEY_SOURCE, ...LINES];

const AT_ONCE = "2026-06-10T00:00:00.000Z";

const ONE_TIME = [
  toPaymentStatement({ n: 1, id: toDeliveryId(1), amount: 150, at: AT_ONCE }),
  toAdjustmentStatement({ n: 2, amount: 40, at: AT_ONCE }),
  toAdjustmentStatement({ n: 1, amount: 30, at: AT_ONCE }),
  toAdjustmentStatement({ n: 3, amount: -20, at: AT_ONCE }),
  toCharge(4, 1, AT_ONCE, 100),
  toSaleStatement({ n: 3, id: toDeliveryId(3), amount: 200, at: AT_ONCE }),
  toCharge(2, 1, AT_ONCE, 60),
  toSaleStatement({ n: 5, id: toDeliveryId(5), amount: 70, at: AT_ONCE }),
  toPaymentStatement({ n: 2, amount: 10, at: AT_ONCE }),
];

const EARLY_PAYMENT = [toPaymentStatement({ n: 1, amount: 500, at: "2026-06-02T00:00:00.000Z" }), toCharge(1, 1, "2026-06-08T00:00:00.000Z", 300)];

const LARGE_LEDGER = [1, 2, 3].map((n) => toCharge(n, 1, `2026-06-0${n}T00:00:00.000Z`, 2_000_000_000));

const FUTURE_ROW = [toCharge(1, 1, "2026-06-10T00:00:00.000Z", 100), toCharge(2, 1, "2026-07-01T00:00:00.000Z", 200)];

const PAID_UP = [
  toCharge(1, 1, "2026-06-10T00:00:00.000Z", 100),
  toPaymentStatement({ n: 1, amount: 100, at: "2026-06-11T00:00:00.000Z", method: "e_wallet" }),
];

const OWN_LIMIT = `update public.customers set credit_limit = 777 where id = '${toCustomerId(1)}'`;

const toLedgerCase = (name: string, query: TJson, { setup = LEDGER, actor = AS_OWNER, id = toCustomerId(1) }: TIdCaseOptions = {}) =>
  toCase(name, { id, query }, { setup, actor });

const LEDGER_CASES = [
  toCase("every source without a query", { id: toCustomerId(1) }, { setup: LEDGER }),
  toLedgerCase("every source, newest first", {}),
  toLedgerCase("the other customer", {}, { id: toCustomerId(2) }),
  toLedgerCase("a customer without entries", {}, { setup: [] }),
  toLedgerCase("all kinds at one time", {}, { setup: ONE_TIME }),
  toLedgerCase("a payment before the charge", {}, { setup: EARLY_PAYMENT }),
  toLedgerCase("a balance below zero", {}, { setup: [toPaymentStatement({ n: 1, amount: 300 })] }),
  toLedgerCase("a paid up customer", {}, { setup: PAID_UP }),
  toLedgerCase("a row dated after now", {}, { setup: FUTURE_ROW }),
  toLedgerCase("an own credit limit", {}, { setup: [...LEDGER, OWN_LIMIT] }),
  toLedgerCase("sums above the integer limit", {}, { setup: LARGE_LEDGER }),
  toLedgerCase("the first page", { pageSize: 3 }),
  toLedgerCase("the second page", { page: 2, pageSize: 3 }),
  toLedgerCase("the last page", { page: 4, pageSize: 3 }),
  toLedgerCase("a page past the end", { page: 99 }),
  toLedgerCase("page and pageSize as text", { page: "2", pageSize: "2" }),
  toLedgerCase("empty page and pageSize", { page: "", pageSize: "" }),
  toLedgerCase("null page and pageSize", { page: null, pageSize: null }),
  toLedgerCase("a null query", null),
  toLedgerCase("a text as the query", "page"),
  toLedgerCase("a list as the query", ["page"]),
  toLedgerCase("pageSize 100", { pageSize: 100 }),
  toLedgerCase("pageSize 101", { pageSize: 101 }),
  toLedgerCase("page 0", { page: 0 }),
  toLedgerCase("page 1.5", { page: 1.5 }),
  toLedgerCase("page 2147483648", { page: 2_147_483_648 }),
  toLedgerCase("a bad page and pageSize", { page: 0, pageSize: 0 }),
  toLedgerCase("an id in capitals", {}, { id: toCustomerId(1).toUpperCase() }),
  toLedgerCase("an unknown customer", {}, { id: UNKNOWN_CUSTOMER }),
  toLedgerCase("a null id", {}, { id: null }),
  toLedgerCase("a number as the id", {}, { id: 5 }),
  toLedgerCase("an id that is no uuid", {}, { id: "customer" }),
  toLedgerCase("a bad page and an unknown id", { page: 0 }, { id: UNKNOWN_CUSTOMER }),
  toLedgerCase("a bad page and an id that is no uuid", { page: 0 }, { id: "customer" }),
  ...toReadAccessCases((name, options) => toLedgerCase(name, {}, options), LEDGER),
];

const PERIOD = { from: "2026-06-01", to: "2026-06-10" };
const JUNE = { from: "2026-06-01", to: "2026-06-30" };

const toChargeOn = (n: number, at: string) => toCharge(n, 1, at, 100 * 2 ** n);

const EDGES = [
  toChargeOn(1, "2026-05-31T15:59:59.999Z"),
  toChargeOn(2, "2026-05-31T16:00:00.000Z"),
  toChargeOn(3, "2026-06-10T15:59:59.999Z"),
  toChargeOn(4, "2026-06-10T16:00:00.000Z"),
  toPaymentStatement({ n: 1, amount: 10, at: "2026-05-20T00:00:00.000Z" }),
  toPaymentStatement({ n: 2, amount: 20, at: "2026-06-05T00:00:00.000Z" }),
  toPaymentStatement({ n: 3, amount: 40, at: "2026-06-12T00:00:00.000Z" }),
  toPaymentStatement({ n: 4, amount: 80, at: "2026-06-06T00:00:00.000Z", isVoided: true }),
  toAdjustmentStatement({ n: 1, amount: 1, at: "2026-05-21T00:00:00.000Z" }),
  toAdjustmentStatement({ n: 2, amount: -2, at: "2026-06-07T00:00:00.000Z" }),
  toAdjustmentStatement({ n: 3, amount: 4, at: "2026-06-13T00:00:00.000Z" }),
];

const VOIDED_LATER = [
  toChargeOn(1, "2026-06-02T00:00:00.000Z"),
  toChargeOn(2, "2026-06-03T00:00:00.000Z"),
  `update public.deliveries set voided_at = '2026-06-12T00:00:00.000Z' where id = '${toDeliveryId(2)}'`,
];

const PAID_LATER = [toChargeOn(1, "2026-06-01T02:00:00.000Z"), toPaymentStatement({ n: 1, amount: 200, at: "2026-06-12T00:00:00.000Z" })];

const toStatementCase = (name: string, query: TJson, { setup = EDGES, actor = AS_OWNER, id = toCustomerId(1) }: TIdCaseOptions = {}) =>
  toCase(name, { id, query }, { setup, actor });

const BAD_DATES: readonly (readonly [string, TJson])[] = [
  ["a null", null],
  ["an empty", ""],
  ["a number as", 20260601],
  ["a word as", "June"],
  ["a short", "2026-6-1"],
  ["a day that does not exist as", "2026-02-30"],
  ["a time as", "2026-06-01T00:00:00Z"],
  ["a space around", " 2026-06-01 "],
  ["the year zero as", "0000-01-01"],
];

const STATEMENT_CASES = [
  toStatementCase("the first and the last millisecond of the period", PERIOD),
  toStatementCase("every source", JUNE, { setup: LEDGER }),
  toStatementCase("the other customer", JUNE, { setup: LEDGER, id: toCustomerId(2) }),
  toStatementCase("all kinds at one time", JUNE, { setup: ONE_TIME }),
  toStatementCase("one day", { from: "2026-06-10", to: "2026-06-10" }),
  toStatementCase("the last day of a month", { from: "2026-05-31", to: "2026-05-31" }),
  toStatementCase("the first day of a month", { from: "2026-06-01", to: "2026-06-01" }),
  toStatementCase("a leap day", { from: "2028-02-29", to: "2028-02-29" }),
  toStatementCase("no movement in the period", { from: "2026-06-20", to: "2026-06-30" }),
  toStatementCase("a period before every entry", { from: "2025-01-01", to: "2025-01-31" }),
  toStatementCase("a customer without entries", PERIOD, { setup: [] }),
  toStatementCase("a payment after the period", PERIOD, { setup: PAID_LATER }),
  toStatementCase("a delivery voided after the period", PERIOD, { setup: VOIDED_LATER }),
  toStatementCase("the aging of a charge on its sixth day", { from: "2026-06-01", to: "2026-06-07" }, { setup: PAID_LATER }),
  toStatementCase("the aging of a charge on its seventh day", { from: "2026-06-01", to: "2026-06-08" }, { setup: PAID_LATER }),
  toStatementCase("each bucket of one customer on the last day", JUNE, { setup: SPREAD, id: toCustomerId(11) }),
  toStatementCase("a payment before the charge", { from: "2026-06-01", to: "2026-06-05" }, { setup: EARLY_PAYMENT }),
  toStatementCase("366 days after the start", { from: "2025-06-01", to: "2026-06-02" }),
  toStatementCase("367 days after the start", { from: "2025-06-01", to: "2026-06-03" }),
  toStatementCase("the first day of the year one", { from: "0001-01-01", to: "0001-01-01" }),
  toStatementCase("the last day of the year 9999", { from: "9999-12-31", to: "9999-12-31" }),
  toStatementCase("the end before the start", { from: "2026-06-02", to: "2026-06-01" }),
  toStatementCase("sums above the integer limit", JUNE, { setup: LARGE_LEDGER }),
  toStatementCase("an own credit limit", JUNE, { setup: [...LEDGER, OWN_LIMIT] }),
  toStatementCase("no credit limit", JUNE, { setup: [...LEDGER, CLEAR_LIMIT] }),
  toStatementCase("a null query", null),
  toStatementCase("an empty query", {}),
  toStatementCase("a text as the query", "2026-06-01"),
  ...BAD_DATES.map(([name, value]) => toStatementCase(`${name} from`, { from: value, to: "2026-06-10" })),
  ...BAD_DATES.map(([name, value]) => toStatementCase(`${name} to`, { from: "2026-06-01", to: value })),
  toStatementCase("without from", { to: "2026-06-10" }),
  toStatementCase("without to", { from: "2026-06-01" }),
  toStatementCase("a bad from and to", { from: "June", to: "July" }),
  toStatementCase("an id in capitals", PERIOD, { id: toCustomerId(1).toUpperCase() }),
  toStatementCase("an unknown customer", PERIOD, { id: UNKNOWN_CUSTOMER }),
  toStatementCase("a null id", PERIOD, { id: null }),
  toStatementCase("a number as the id", PERIOD, { id: 5 }),
  toStatementCase("an id that is no uuid", PERIOD, { id: "customer" }),
  toStatementCase("a bad from and an unknown id", { from: "June", to: "2026-06-10" }, { id: UNKNOWN_CUSTOMER }),
  toStatementCase("a long period and an unknown id", { from: "2025-06-01", to: "2026-06-03" }, { id: UNKNOWN_CUSTOMER }),
  toStatementCase("a bad period and an id that is no uuid", { from: "June", to: "2026-06-10" }, { id: "customer" }),
  ...toReadAccessCases((name, options) => toStatementCase(name, PERIOD, options), EDGES),
];

export const receivableCases: TCasesByFunction = {
  record_receivable_payment: { ...rpcContract.record_receivable_payment, cases: PAYMENT_CASES, races: PAYMENT_RACES },
  create_credit_adjustment: { ...rpcContract.create_credit_adjustment, cases: ADJUSTMENT_CASES, races: ADJUSTMENT_RACES },
  list_receivables: { ...rpcContract.list_receivables, cases: LIST_CASES, races: [] },
  get_customer_ledger: { ...rpcContract.get_customer_ledger, cases: LEDGER_CASES, races: [] },
  get_customer_statement: { ...rpcContract.get_customer_statement, cases: STATEMENT_CASES, races: [] },
};
