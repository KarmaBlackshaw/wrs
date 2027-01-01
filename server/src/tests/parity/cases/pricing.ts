import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { SETUP_TIME } from "./support/setupTime.ts";

type TProductSetup = { n: number; name?: string; parent?: number; label?: string; isActive?: boolean };

type TTierSetup = {
  n: number;
  product?: number;
  type?: "retail" | "wholesale";
  minQty?: number;
  amount?: number | null;
  from?: string;
};

type TSpecialSetup = { customer?: number; product?: number; amount?: number | null; from?: string };

type TCustomerSetup = { n: number; type?: "retail" | "wholesale"; status?: "pending" | "active" };

const NOW = "2026-06-15T04:00:00.000Z";
const ONE_MS_LATER = "2026-06-15T04:00:00.001Z";
const PAST = "2026-01-01T00:00:00.000Z";
const LATER_PAST = "2026-02-01T00:00:00.000Z";
const LATEST_PAST = "2026-03-01T00:00:00.000Z";
const OTHERS_PAST = "2026-05-01T00:00:00.000Z";
const FUTURE = "2026-07-01T00:00:00.000Z";
const LATER_FUTURE = "2026-08-01T00:00:00.000Z";
const LATEST_FUTURE = "2026-09-01T00:00:00.000Z";
const MAX = 2_147_483_647;

const toProductId = (n: number) => `00000000-0000-4000-a500-${String(n).padStart(12, "0")}`;
const toTierId = (n: number) => `00000000-0000-4000-a600-${String(n).padStart(12, "0")}`;
const toCustomerId = (n: number) => `00000000-0000-4000-a700-${String(n).padStart(12, "0")}`;
const UNKNOWN_PRODUCT_ID = toProductId(999);
const UNKNOWN_CUSTOMER_ID = toCustomerId(999);

const toSqlText = (value?: string) => (value == null ? "null" : `'${value}'`);

const toProductStatement = ({ n, name = `Product ${n}`, parent, label, isActive = true }: TProductSetup) =>
  `insert into public.products (id, created_at, updated_at, name, kind, parent_id, variation_label, active)
    values ('${toProductId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${name}', 'other',
      ${toSqlText(parent == null ? undefined : toProductId(parent))}, ${toSqlText(label)}, ${isActive})`;

const toPriceStatement = ({ n, amount, from = PAST }: { n: number; amount: number; from?: string }) =>
  `insert into public.prices (product_id, amount, effective_from) values ('${toProductId(n)}', ${amount}, '${from}')`;

const toTierStatement = ({ n, product = 1, type, minQty = 10, amount = 2500, from = PAST }: TTierSetup) =>
  `insert into public.price_tiers (id, product_id, customer_type, min_qty, amount, effective_from)
    values ('${toTierId(n)}', '${toProductId(product)}', ${toSqlText(type)}, ${minQty}, ${amount ?? "null"}, '${from}')`;

const toCustomerStatement = ({ n, type = "retail", status = "active" }: TCustomerSetup) =>
  `insert into public.customers (id, created_at, updated_at, first_name, last_name, phone, address, status, customer_type)
    values ('${toCustomerId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', 'Ana', 'Cruz', '0900000${n}', 'Purok 1', '${status}', '${type}')`;

const toSpecialStatement = ({ customer = 1, product = 1, amount = 2700, from = PAST }: TSpecialSetup) =>
  `insert into public.customer_prices (customer_id, product_id, amount, effective_from)
    values ('${toCustomerId(customer)}', '${toProductId(product)}', ${amount ?? "null"}, '${from}')`;

const FAMILY = [
  toProductStatement({ n: 1, name: "Water" }),
  toPriceStatement({ n: 1, amount: 3000 }),
  toProductStatement({ n: 2, name: "Water - 1L", parent: 1, label: "1L" }),
  toProductStatement({ n: 3, name: "Juice" }),
  toPriceStatement({ n: 3, amount: 4000 }),
  toCustomerStatement({ n: 1 }),
  toCustomerStatement({ n: 2, type: "wholesale", status: "pending" }),
  toTierStatement({ n: 90, product: 3, amount: 1500, from: OTHERS_PAST }),
  toTierStatement({ n: 91, product: 3, type: "wholesale", minQty: 1, amount: 1400, from: OTHERS_PAST }),
  toSpecialStatement({ customer: 2, product: 3, amount: 1300, from: OTHERS_PAST }),
  toSpecialStatement({ customer: 2, product: 1, amount: 1200, from: OTHERS_PAST }),
];

const toCase = (name: string, args: TJsonObject, setup: readonly string[] = []) => ({
  name,
  args,
  setup: [...FAMILY, ...setup],
  now: NOW,
  ...AS_OWNER,
});

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toListTiersCase = (name: string, setup: readonly string[] = [], productId: TJson = toProductId(1)) => toCase(name, { product_id: productId }, setup);

const LIST_TIER_CASES = [
  toListTiersCase("tiers come back by audience, quantity and time", [
    toTierStatement({ n: 1, type: "wholesale", minQty: 20 }),
    toTierStatement({ n: 2, type: "wholesale", minQty: 5 }),
    toTierStatement({ n: 3, type: "retail", minQty: 20 }),
    toTierStatement({ n: 4, type: "retail", minQty: 5, from: LATEST_FUTURE }),
    toTierStatement({ n: 5, type: "retail", minQty: 5, from: FUTURE }),
    toTierStatement({ n: 6, type: "retail", minQty: 5 }),
    toTierStatement({ n: 7, minQty: 20 }),
    toTierStatement({ n: 8, minQty: 5 }),
  ]),
  toListTiersCase("a version from exactly now is current", [toTierStatement({ n: 1 }), toTierStatement({ n: 2, amount: 2000, from: NOW })]),
  toListTiersCase("a version one millisecond later is listed beside the current one", [
    toTierStatement({ n: 1 }),
    toTierStatement({ n: 2, amount: 2000, from: ONE_MS_LATER }),
  ]),
  toListTiersCase("of two past versions only the newer one is listed", [toTierStatement({ n: 1, from: LATER_PAST }), toTierStatement({ n: 2, amount: 2000 })]),
  toListTiersCase("a removed tier keeps its older version hidden", [toTierStatement({ n: 1 }), toTierStatement({ n: 2, amount: null, from: LATER_PAST })]),
  toListTiersCase("removed now with a future version lists only the future one", [
    toTierStatement({ n: 1 }),
    toTierStatement({ n: 2, amount: null, from: NOW }),
    toTierStatement({ n: 3, amount: 2000, from: FUTURE }),
  ]),
  toListTiersCase("a future removal is not listed", [toTierStatement({ n: 1 }), toTierStatement({ n: 2, amount: null, from: FUTURE })]),
  toListTiersCase("each audience and quantity keeps its own current version", [
    toTierStatement({ n: 1, from: LATEST_PAST }),
    toTierStatement({ n: 2, type: "retail", from: LATER_PAST }),
    toTierStatement({ n: 3, type: "wholesale" }),
    toTierStatement({ n: 4, minQty: 5 }),
    toTierStatement({ n: 5, minQty: 20, from: LATER_PAST }),
  ]),
  toListTiersCase("a tier of zero", [toTierStatement({ n: 1, amount: 0 })]),
  toListTiersCase("only a future version", [toTierStatement({ n: 1, from: FUTURE })]),
  toListTiersCase("a product with no tiers"),
  toListTiersCase("a variation of a product with tiers", [toTierStatement({ n: 1 })], toProductId(2)),
  toListTiersCase(
    "an inactive product lists its tiers",
    [toProductStatement({ n: 4, isActive: false }), toTierStatement({ n: 1, product: 4 })],
    toProductId(4)
  ),
  toListTiersCase("an unknown product", [], UNKNOWN_PRODUCT_ID),
  toListTiersCase("an unknown product id in capitals", [], UNKNOWN_PRODUCT_ID.toUpperCase()),
  toListTiersCase("a known product id in capitals", [toTierStatement({ n: 1 })], toProductId(1).toUpperCase()),
  toListTiersCase("a null product id", [], null),
];

const toSetTierCase = (name: string, body: TJson, { productId = toProductId(1), setup = [] }: { productId?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { product_id: productId, body }, setup);

const GOOD_TIER: TJsonObject = { minQty: 10, amount: 2500 };

const toTierFieldCase = (name: string, changes: TJsonObject) => toSetTierCase(name, { ...GOOD_TIER, ...changes });

const toTierTimeCase = (name: string, effectiveFrom: TJson) => toTierFieldCase(name, { effectiveFrom });

const toTextOfLength = (length: number) => `2026-07-01T00:00:00.${"1".repeat(length - 21)}Z`;

const TIME_TEXTS = [
  { name: "a past time", effectiveFrom: PAST },
  { name: "a future time", effectiveFrom: FUTURE },
  { name: "a time exactly now", effectiveFrom: NOW },
  { name: "a fraction past the millisecond is cut", effectiveFrom: "2026-07-01T00:00:00.1239Z" },
  { name: "seven nines round up to the next second", effectiveFrom: "2026-07-01T00:00:00.9999999Z" },
  { name: "a fraction below the microsecond rounding stays", effectiveFrom: "2026-07-01T00:00:00.9999994Z" },
  { name: "a time without seconds", effectiveFrom: "2026-07-01T00:00Z" },
  { name: "a time with an offset", effectiveFrom: "2026-07-01T00:00:00+08:00" },
  { name: "a lowercase z", effectiveFrom: "2026-07-01T00:00:00z" },
  { name: "30 February", effectiveFrom: "2026-02-30T00:00:00Z" },
  { name: "year 0000", effectiveFrom: "0000-01-01T00:00:00Z" },
  { name: "year 0001", effectiveFrom: "0001-01-01T00:00:00Z" },
  { name: "hour 24", effectiveFrom: "2026-07-01T24:00:00Z" },
  { name: "a time of 149 characters", effectiveFrom: toTextOfLength(149) },
  { name: "a time of 150 characters", effectiveFrom: toTextOfLength(150) },
  { name: "a number as the time", effectiveFrom: 20_260_701 },
  { name: "a null time", effectiveFrom: null },
];

const SET_TIER_CASES = [
  toSetTierCase("a new tier without an audience", GOOD_TIER),
  toTierFieldCase("a new tier with a null audience", { customerType: null }),
  toTierFieldCase("a new retail tier", { customerType: "retail" }),
  toTierFieldCase("a new wholesale tier", { customerType: "wholesale" }),
  toSetTierCase(
    "the same everyone version again replaces the amount",
    { minQty: 10, amount: 2000, effectiveFrom: PAST },
    { setup: [toTierStatement({ n: 1 })] }
  ),
  toSetTierCase(
    "the same wholesale version again replaces the amount",
    { customerType: "wholesale", minQty: 10, amount: 2000, effectiveFrom: PAST },
    { setup: [toTierStatement({ n: 1, type: "wholesale" })] }
  ),
  toSetTierCase(
    "a removed version set again at its instant",
    { minQty: 10, amount: 2000, effectiveFrom: PAST },
    { setup: [toTierStatement({ n: 1, amount: null })] }
  ),
  toSetTierCase(
    "the same quantity for another audience is a new row",
    { customerType: "retail", minQty: 10, amount: 2000, effectiveFrom: PAST },
    { setup: [toTierStatement({ n: 1 })] }
  ),
  toTierFieldCase("an everyone tier from 1", { minQty: 1 }),
  toTierFieldCase("a null audience from 1", { customerType: null, minQty: 1 }),
  toTierFieldCase("an everyone tier from 2", { minQty: 2 }),
  toTierFieldCase("a retail tier from 1", { customerType: "retail", minQty: 1 }),
  toTierFieldCase("an everyone tier from 1 with a bad amount", { minQty: 1, amount: "5" }),
  toTierFieldCase("an unknown audience", { customerType: "vip" }),
  toTierFieldCase("an empty audience", { customerType: "" }),
  toTierFieldCase("a number as the audience", { customerType: 1 }),
  toSetTierCase("a missing quantity", { amount: 2500 }),
  toTierFieldCase("a quantity of zero", { customerType: "retail", minQty: 0 }),
  toTierFieldCase("a fraction quantity", { minQty: 1.5 }),
  toTierFieldCase("a text quantity", { minQty: "5" }),
  toTierFieldCase("the highest quantity", { minQty: MAX }),
  toTierFieldCase("one above the highest quantity", { minQty: MAX + 1 }),
  toSetTierCase("a missing amount", { minQty: 10 }),
  toTierFieldCase("an amount of minus one", { amount: -1 }),
  toTierFieldCase("an amount of zero", { amount: 0 }),
  toTierFieldCase("a fraction amount", { amount: 1.5 }),
  toTierFieldCase("a text amount", { amount: "5" }),
  toTierFieldCase("the highest amount", { amount: MAX }),
  toTierFieldCase("one above the highest amount", { amount: MAX + 1 }),
  toTierFieldCase("an amount above the base price", { amount: 9000 }),
  toSetTierCase("a product without a base price", GOOD_TIER, { productId: toProductId(2) }),
  ...TIME_TEXTS.map(({ name, effectiveFrom }) => toTierTimeCase(name, effectiveFrom)),
  toSetTierCase("an inactive product gets a tier", GOOD_TIER, { productId: toProductId(4), setup: [toProductStatement({ n: 4, isActive: false })] }),
  toSetTierCase("a variation gets a tier", { ...GOOD_TIER, effectiveFrom: FUTURE }, { productId: toProductId(2) }),
  toSetTierCase("a list as the body", []),
  toSetTierCase("a null body", null),
  toSetTierCase("an unknown product with a good body", GOOD_TIER, { productId: UNKNOWN_PRODUCT_ID }),
  toSetTierCase("an unknown product with a bad body reports the body", { minQty: 10, amount: "x" }, { productId: UNKNOWN_PRODUCT_ID }),
  toSetTierCase("a product id in capitals is answered in lower case", GOOD_TIER, { productId: toProductId(1).toUpperCase() }),
  toSetTierCase("a null product id", GOOD_TIER, { productId: null }),
];

const toRemoveTierCase = (name: string, body: TJson, { productId = toProductId(1), setup = [] }: { productId?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { product_id: productId, body }, setup);

const TIER = [toTierStatement({ n: 1 })];
const THE_TIER: TJsonObject = { minQty: 10 };

const toRemoveTierTimeCase = (name: string, effectiveFrom: TJson) => toRemoveTierCase(name, { ...THE_TIER, effectiveFrom }, { setup: TIER });

const REMOVE_TIER_CASES = [
  toRemoveTierCase("a current tier", THE_TIER, { setup: TIER }),
  toRemoveTierCase("a tier with only a future version", THE_TIER, { setup: [toTierStatement({ n: 1, from: FUTURE })] }),
  toRemoveTierCase("an already removed tier", THE_TIER, { setup: [toTierStatement({ n: 1, amount: null })] }),
  toRemoveTierCase("a removal at the instant of a version", { ...THE_TIER, effectiveFrom: PAST }, { setup: TIER }),
  toRemoveTierCase("a retail tier", { customerType: "retail", minQty: 10 }, { setup: [toTierStatement({ n: 1, type: "retail" })] }),
  toRemoveTierCase("an everyone tier when only a retail one exists", THE_TIER, { setup: [toTierStatement({ n: 1, type: "retail" })] }),
  toRemoveTierCase("a retail tier when only an everyone one exists", { customerType: "retail", minQty: 10 }, { setup: TIER }),
  toRemoveTierCase("another quantity only", { minQty: 11 }, { setup: TIER }),
  toRemoveTierCase("a tier of another product only", THE_TIER),
  toRemoveTierCase("an everyone tier from 1", { minQty: 1 }, { setup: TIER }),
  toRemoveTierCase("a quantity of zero", { minQty: 0 }, { setup: TIER }),
  toRemoveTierCase("one above the highest quantity", { minQty: MAX + 1 }, { setup: TIER }),
  toRemoveTierCase("an unknown audience", { customerType: "vip", minQty: 10 }, { setup: TIER }),
  toRemoveTierTimeCase("a future removal", FUTURE),
  toRemoveTierTimeCase("a fraction past the millisecond is cut", "2026-07-01T00:00:00.1239Z"),
  toRemoveTierTimeCase("seven nines round up to the next second", "2026-07-01T00:00:00.9999999Z"),
  toRemoveTierTimeCase("a null time", null),
  toRemoveTierTimeCase("a time of 150 characters", toTextOfLength(150)),
  toRemoveTierCase("an unknown product with a good body", THE_TIER, { productId: UNKNOWN_PRODUCT_ID }),
  toRemoveTierCase("an unknown product with a bad body reports the body", { minQty: 0 }, { productId: UNKNOWN_PRODUCT_ID }),
  toRemoveTierCase("a product id in capitals is answered in lower case", THE_TIER, { productId: toProductId(1).toUpperCase(), setup: TIER }),
  toRemoveTierCase("an unknown product id in capitals", THE_TIER, { productId: UNKNOWN_PRODUCT_ID.toUpperCase() }),
  toRemoveTierCase("a missing tier of a product id in capitals", THE_TIER, { productId: toProductId(1).toUpperCase() }),
  toRemoveTierCase("a null product id", THE_TIER, { productId: null }),
  toRemoveTierCase("a list as the body", [], { setup: TIER }),
];

const toPricingCase = (name: string, setup: readonly string[] = [], customerId: TJson = toCustomerId(1)) => toCase(name, { customer_id: customerId }, setup);

const NAMED_PRODUCTS = [
  toProductStatement({ n: 10, name: "Zeta" }),
  toProductStatement({ n: 11, name: "Alpha" }),
  toProductStatement({ n: 12, name: "Middle" }),
];

const PRICING_CASES = [
  toPricingCase("prices come back by product name and time", [
    ...NAMED_PRODUCTS,
    toSpecialStatement({ product: 10 }),
    toSpecialStatement({ product: 12 }),
    toSpecialStatement({ product: 11, from: LATEST_FUTURE }),
    toSpecialStatement({ product: 11, from: FUTURE }),
    toSpecialStatement({ product: 11 }),
  ]),
  toPricingCase("two products with one name come back by time before id", [
    toProductStatement({ n: 10, name: "Same" }),
    toProductStatement({ n: 11, name: "Same" }),
    toSpecialStatement({ product: 10, from: LATER_PAST }),
    toSpecialStatement({ product: 11 }),
  ]),
  toPricingCase("a version from exactly now is current", [toSpecialStatement({}), toSpecialStatement({ amount: 2000, from: NOW })]),
  toPricingCase("a version one millisecond later is listed beside the current one", [
    toSpecialStatement({}),
    toSpecialStatement({ amount: 2000, from: ONE_MS_LATER }),
  ]),
  toPricingCase("of two past versions only the newer one is listed", [toSpecialStatement({ from: LATER_PAST }), toSpecialStatement({ amount: 2000 })]),
  toPricingCase("a removed price keeps its older version hidden", [toSpecialStatement({}), toSpecialStatement({ amount: null, from: LATER_PAST })]),
  toPricingCase("removed now with a future version lists only the future one", [
    toSpecialStatement({}),
    toSpecialStatement({ amount: null, from: NOW }),
    toSpecialStatement({ amount: 2000, from: FUTURE }),
  ]),
  toPricingCase("a future removal is not listed", [toSpecialStatement({}), toSpecialStatement({ amount: null, from: FUTURE })]),
  toPricingCase("each product keeps its own current version", [toSpecialStatement({}), toSpecialStatement({ product: 3, from: LATER_PAST })]),
  toPricingCase("another customer's newer price on the same product is left out", [toSpecialStatement({})]),
  toPricingCase("an inactive product and a variation are listed", [
    toProductStatement({ n: 4, isActive: false }),
    toSpecialStatement({ product: 4 }),
    toSpecialStatement({ product: 2 }),
  ]),
  toPricingCase("a pending wholesale customer", [], toCustomerId(2)),
  toPricingCase("a price of zero", [toSpecialStatement({ amount: 0 })]),
  toPricingCase("a customer without prices"),
  toPricingCase("an unknown customer", [], UNKNOWN_CUSTOMER_ID),
  toPricingCase("an unknown customer id in capitals", [], UNKNOWN_CUSTOMER_ID.toUpperCase()),
  toPricingCase("a known customer id in capitals", [toSpecialStatement({})], toCustomerId(1).toUpperCase()),
  toPricingCase("a null customer id", [], null),
];

const toSetPriceCase = (name: string, body: TJson, { customerId = toCustomerId(1), setup = [] }: { customerId?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { customer_id: customerId, body }, setup);

const GOOD_PRICE: TJsonObject = { productId: toProductId(1), amount: 2600 };

const toPriceFieldCase = (name: string, changes: TJsonObject) => toSetPriceCase(name, { ...GOOD_PRICE, ...changes });

const SET_PRICE_CASES = [
  toSetPriceCase("a new price", GOOD_PRICE),
  toSetPriceCase("the same instant again replaces the amount", { ...GOOD_PRICE, effectiveFrom: PAST }, { setup: [toSpecialStatement({})] }),
  toSetPriceCase("a removed version set again", { ...GOOD_PRICE, effectiveFrom: PAST }, { setup: [toSpecialStatement({ amount: null })] }),
  toPriceFieldCase("a product without a base price", { productId: toProductId(2) }),
  toPriceFieldCase("a price above the base price", { amount: 9000 }),
  toPriceFieldCase("a price of zero", { amount: 0 }),
  toSetPriceCase("a price beside a tier on the same product", GOOD_PRICE, { setup: TIER }),
  toSetPriceCase("an inactive product", { ...GOOD_PRICE, productId: toProductId(4) }, { setup: [toProductStatement({ n: 4, isActive: false })] }),
  toSetPriceCase("a pending customer", GOOD_PRICE, { customerId: toCustomerId(2) }),
  toSetPriceCase("a missing product id", { amount: 2600 }),
  toPriceFieldCase("a null product id in the body", { productId: null }),
  toPriceFieldCase("a product id that is not a uuid", { productId: "water" }),
  toPriceFieldCase("an unknown product", { productId: UNKNOWN_PRODUCT_ID }),
  toPriceFieldCase("an unknown product id in capitals", { productId: UNKNOWN_PRODUCT_ID.toUpperCase() }),
  toPriceFieldCase("a known product id in capitals", { productId: toProductId(1).toUpperCase() }),
  toPriceFieldCase("an amount of minus one", { amount: -1 }),
  toPriceFieldCase("one above the highest amount", { amount: MAX + 1 }),
  toPriceFieldCase("a fraction amount", { amount: 1.5 }),
  toSetPriceCase("a missing amount", { productId: toProductId(1) }),
  toPriceFieldCase("a fraction past the millisecond is cut", { effectiveFrom: "2026-07-01T00:00:00.1239Z" }),
  toPriceFieldCase("seven nines round up to the next second", { effectiveFrom: "2026-07-01T00:00:00.9999999Z" }),
  toPriceFieldCase("a time of 150 characters", { effectiveFrom: toTextOfLength(150) }),
  toPriceFieldCase("a null time", { effectiveFrom: null }),
  toSetPriceCase("an unknown customer and an unknown product", { ...GOOD_PRICE, productId: UNKNOWN_PRODUCT_ID }, { customerId: UNKNOWN_CUSTOMER_ID }),
  toSetPriceCase("an unknown customer with a bad body", { ...GOOD_PRICE, amount: "x" }, { customerId: UNKNOWN_CUSTOMER_ID }),
  toPriceFieldCase("an unknown product with a bad amount", { productId: UNKNOWN_PRODUCT_ID, amount: "x" }),
  toSetPriceCase("a customer id in capitals", GOOD_PRICE, { customerId: toCustomerId(1).toUpperCase() }),
  toSetPriceCase("a null customer id", GOOD_PRICE, { customerId: null }),
  toSetPriceCase("a list as the body", []),
];

const toRemovePriceCase = (name: string, body: TJson, { customerId = toCustomerId(1), setup = [] }: { customerId?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { customer_id: customerId, body }, setup);

const SPECIAL = [toSpecialStatement({})];
const THE_PRICE: TJsonObject = { productId: toProductId(1) };

const toRemovePriceTimeCase = (name: string, effectiveFrom: TJson) => toRemovePriceCase(name, { ...THE_PRICE, effectiveFrom }, { setup: SPECIAL });

const REMOVE_PRICE_CASES = [
  toRemovePriceCase("a current price", THE_PRICE, { setup: SPECIAL }),
  toRemovePriceCase("a price with only a future version", THE_PRICE, { setup: [toSpecialStatement({ from: FUTURE })] }),
  toRemovePriceCase("an already removed price", THE_PRICE, { setup: [toSpecialStatement({ amount: null })] }),
  toRemovePriceCase("a removal at the instant of a version", { ...THE_PRICE, effectiveFrom: PAST }, { setup: SPECIAL }),
  toRemovePriceCase("only another customer has a price on the product", THE_PRICE),
  toRemovePriceCase("a price on another product only", THE_PRICE, { setup: [toSpecialStatement({ product: 3 })] }),
  toRemovePriceCase("an unknown product", { productId: UNKNOWN_PRODUCT_ID }, { setup: SPECIAL }),
  toRemovePriceCase("a missing product id", {}, { setup: SPECIAL }),
  toRemovePriceCase("a product id in capitals is answered in lower case", { productId: toProductId(1).toUpperCase() }, { setup: SPECIAL }),
  toRemovePriceCase("a missing price of a product id in capitals", { productId: UNKNOWN_PRODUCT_ID.toUpperCase() }),
  toRemovePriceTimeCase("a future removal", FUTURE),
  toRemovePriceTimeCase("a fraction past the millisecond is cut", "2026-07-01T00:00:00.1239Z"),
  toRemovePriceTimeCase("seven nines round up to the next second", "2026-07-01T00:00:00.9999999Z"),
  toRemovePriceTimeCase("a null time", null),
  toRemovePriceTimeCase("a time of 150 characters", toTextOfLength(150)),
  toRemovePriceCase("an unknown customer with a good body", THE_PRICE, { customerId: UNKNOWN_CUSTOMER_ID }),
  toRemovePriceCase("an unknown customer with a bad body", { productId: "water" }, { customerId: UNKNOWN_CUSTOMER_ID }),
  toRemovePriceCase("a customer id in capitals", THE_PRICE, { customerId: toCustomerId(1).toUpperCase(), setup: SPECIAL }),
  toRemovePriceCase("a null customer id", THE_PRICE, { customerId: null }),
  toRemovePriceCase("a list as the body", [], { setup: SPECIAL }),
];

const toTypeCase = (name: string, body: TJson, { customerId = toCustomerId(1), setup = [] }: { customerId?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { customer_id: customerId, body }, setup);

const TO_WHOLESALE: TJsonObject = { customerType: "wholesale" };

const SET_TYPE_CASES = [
  toTypeCase("retail becomes wholesale", TO_WHOLESALE),
  toTypeCase("wholesale becomes retail", { customerType: "retail" }, { customerId: toCustomerId(2) }),
  toTypeCase("the same audience again", { customerType: "retail" }),
  toTypeCase("a pending customer", TO_WHOLESALE, { customerId: toCustomerId(2) }),
  toTypeCase("a customer keeps the own prices", TO_WHOLESALE, { setup: SPECIAL }),
  toTypeCase("a missing audience", {}),
  toTypeCase("a null audience", { customerType: null }),
  toTypeCase("an unknown audience", { customerType: "vip" }),
  toTypeCase("a number as the audience", { customerType: 1 }),
  toTypeCase("a list as the body", []),
  toTypeCase("an unknown customer with a good body", TO_WHOLESALE, { customerId: UNKNOWN_CUSTOMER_ID }),
  toTypeCase("an unknown customer with a bad body", { customerType: "vip" }, { customerId: UNKNOWN_CUSTOMER_ID }),
  toTypeCase("a customer id in capitals", TO_WHOLESALE, { customerId: toCustomerId(1).toUpperCase() }),
  toTypeCase("a null customer id", TO_WHOLESALE, { customerId: null }),
];

const toSetTierCall = (body: TJsonObject, product = 1) => toCall("set_price_tier", { product_id: toProductId(product), body });

const toRemoveTierCall = (body: TJsonObject) => toCall("remove_price_tier", { product_id: toProductId(1), body });

const toSetPriceCall = (body: TJsonObject, { customer = 1, product = 1 }: { customer?: number; product?: number } = {}) =>
  toCall("set_customer_price", { customer_id: toCustomerId(customer), body: { productId: toProductId(product), ...body } });

const toRemovePriceCall = (body: TJsonObject = {}) =>
  toCall("remove_customer_price", { customer_id: toCustomerId(1), body: { productId: toProductId(1), ...body } });

const toTypeCall = (customerType: "retail" | "wholesale", customer = 1) =>
  toCall("set_customer_type", { customer_id: toCustomerId(customer), body: { customerType } });

const toProductCall = (product: number, body: TJsonObject) => toCall("update_product", { id: toProductId(product), body });

const FIRST_TIER = toSetTierCall({ minQty: 10, amount: 100, effectiveFrom: FUTURE });
const FIRST_PRICE = toSetPriceCall({ amount: 100, effectiveFrom: FUTURE });

export const pricingCases: TCasesByFunction = {
  list_price_tiers: {
    ...rpcContract.list_price_tiers,
    cases: LIST_TIER_CASES,
    races: [],
  },
  set_price_tier: {
    ...rpcContract.set_price_tier,
    cases: SET_TIER_CASES,
    races: [
      {
        name: "the same tier and instant with another amount",
        setup: FAMILY,
        first: FIRST_TIER,
        second: toSetTierCall({ minQty: 10, amount: 200, effectiveFrom: FUTURE }),
      },
      {
        name: "the same tier with another instant",
        setup: FAMILY,
        first: FIRST_TIER,
        second: toSetTierCall({ minQty: 10, amount: 200, effectiveFrom: LATER_FUTURE }),
      },
      {
        name: "a tier is removed and then set at the same instant",
        setup: [...FAMILY, ...TIER],
        first: toRemoveTierCall({ minQty: 10, effectiveFrom: FUTURE }),
        second: FIRST_TIER,
      },
      { name: "a product is deactivated before it gets a tier", setup: FAMILY, first: toProductCall(1, { active: false }), second: FIRST_TIER },
      { name: "another product does not wait", setup: FAMILY, first: FIRST_TIER, second: toSetTierCall({ minQty: 10, amount: 200, effectiveFrom: FUTURE }, 2) },
    ],
  },
  remove_price_tier: {
    ...rpcContract.remove_price_tier,
    cases: REMOVE_TIER_CASES,
    races: [
      { name: "the first version of a tier is set and then removed", setup: FAMILY, first: FIRST_TIER, second: toRemoveTierCall({ minQty: 10 }) },
      {
        name: "a version is set and then removed at the same instant",
        setup: [...FAMILY, ...TIER],
        first: FIRST_TIER,
        second: toRemoveTierCall({ minQty: 10, effectiveFrom: FUTURE }),
      },
      { name: "two removals of one tier", setup: [...FAMILY, ...TIER], first: toRemoveTierCall(THE_TIER), second: toRemoveTierCall(THE_TIER) },
    ],
  },
  get_customer_pricing: {
    ...rpcContract.get_customer_pricing,
    cases: PRICING_CASES,
    races: [],
  },
  set_customer_price: {
    ...rpcContract.set_customer_price,
    cases: SET_PRICE_CASES,
    races: [
      {
        name: "the same customer, product and instant with another amount",
        setup: FAMILY,
        first: FIRST_PRICE,
        second: toSetPriceCall({ amount: 200, effectiveFrom: FUTURE }),
      },
      {
        name: "a price is removed and then set at the same instant",
        setup: [...FAMILY, ...SPECIAL],
        first: toRemovePriceCall({ effectiveFrom: FUTURE }),
        second: FIRST_PRICE,
      },
      { name: "the audience is set before a price", setup: FAMILY, first: toTypeCall("wholesale"), second: FIRST_PRICE },
      {
        name: "a product is renamed before it gets a price",
        setup: FAMILY,
        first: toProductCall(3, { name: "Mango juice" }),
        second: toSetPriceCall({ amount: 100, effectiveFrom: FUTURE }, { product: 3 }),
      },
      { name: "a product is deactivated before it gets a price", setup: FAMILY, first: toProductCall(1, { active: false }), second: FIRST_PRICE },
      {
        name: "another customer on the same product does not wait",
        setup: FAMILY,
        first: FIRST_PRICE,
        second: toSetPriceCall({ amount: 200, effectiveFrom: FUTURE }, { customer: 2 }),
      },
    ],
  },
  remove_customer_price: {
    ...rpcContract.remove_customer_price,
    cases: REMOVE_PRICE_CASES,
    races: [
      { name: "the first price is set and then removed", setup: FAMILY, first: FIRST_PRICE, second: toRemovePriceCall() },
      {
        name: "a version is set and then removed at the same instant",
        setup: [...FAMILY, ...SPECIAL],
        first: FIRST_PRICE,
        second: toRemovePriceCall({ effectiveFrom: FUTURE }),
      },
    ],
  },
  set_customer_type: {
    ...rpcContract.set_customer_type,
    cases: SET_TYPE_CASES,
    races: [
      { name: "a price is set before the audience", setup: FAMILY, first: FIRST_PRICE, second: toTypeCall("wholesale") },
      { name: "wholesale and then retail", setup: FAMILY, first: toTypeCall("wholesale"), second: toTypeCall("retail") },
      { name: "another customer does not wait", setup: FAMILY, first: toTypeCall("wholesale"), second: toTypeCall("retail", 2) },
    ],
  },
};
