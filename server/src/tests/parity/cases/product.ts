import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { DELETE_SLIM_TYPE } from "./support/deleteSlimType.ts";
import { RIDER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { STAFF_ACTORS } from "./support/staffActors.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";

type TProductSetup = {
  n: number;
  name?: string;
  kind?: "refill" | "container" | "bottled" | "other";
  containerType?: "round" | "slim";
  parent?: number;
  label?: string;
  isActive?: boolean;
  createdAt?: string;
};

type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace?: string }; now?: string };

const NOW = "2026-06-15T04:00:00.000Z";
const BEFORE_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MIDNIGHT = "2026-06-15T16:00:00.000Z";
const LATER_SETUP_TIME = "2026-02-01T00:00:00Z";
const LATEST_SETUP_TIME = "2026-03-01T00:00:00Z";
const EMOJI = "😀";

const toProductId = (n: number) => `00000000-0000-4000-a500-${String(n).padStart(12, "0")}`;
const toConsumableId = (n: number) => `00000000-0000-4000-8000-0005${String(n).padStart(8, "0")}`;
const UNKNOWN_PRODUCT_ID = toProductId(999);

const toSqlText = (value?: string) => (value == null ? "null" : `'${value.replaceAll("'", "''")}'`);

const toProductStatement = ({
  n,
  name = `Product ${n}`,
  kind = "other",
  containerType,
  parent,
  label,
  isActive = true,
  createdAt = SETUP_TIME,
}: TProductSetup) =>
  `insert into public.products (id, created_at, updated_at, name, kind, container_type, parent_id, variation_label, active)
    values ('${toProductId(n)}', '${createdAt}', '${createdAt}', ${toSqlText(name)}, '${kind}', ${toSqlText(containerType)},
      ${toSqlText(parent == null ? undefined : toProductId(parent))}, ${toSqlText(label)}, ${isActive})`;

const toVariationStatement = ({ parentName = "Water", label, ...rest }: TProductSetup & { parent: number; label: string; parentName?: string }) =>
  toProductStatement({ name: `${parentName} - ${label}`, label, ...rest });

const toPriceStatement = ({ n, amount, from }: { n: number; amount: number; from: string }) =>
  `insert into public.prices (product_id, amount, effective_from) values ('${toProductId(n)}', ${amount}, '${from}')`;

const toUsageStatement = ({ n, consumable, qty }: { n: number; consumable: number; qty: number }) =>
  `insert into public.product_usages (product_id, consumable_id, qty_per_unit) values ('${toProductId(n)}', '${toConsumableId(consumable)}', ${qty})`;

const CLEAR_PRODUCTS = "delete from public.products";

const WATER = [
  toProductStatement({ n: 1, name: "Water", kind: "refill", containerType: "round" }),
  toPriceStatement({ n: 1, amount: 3000, from: "2026-01-01T00:00:00.000Z" }),
];

const WATER_TRAITS: Pick<TProductSetup, "kind" | "containerType"> = { kind: "refill", containerType: "round" };

const FAMILY = [
  ...WATER,
  toVariationStatement({ n: 2, parent: 1, label: "1L", createdAt: LATER_SETUP_TIME, ...WATER_TRAITS }),
  toVariationStatement({ n: 3, parent: 1, label: "500mL", createdAt: LATEST_SETUP_TIME, ...WATER_TRAITS }),
  toProductStatement({ n: 4, name: "Juice" }),
  toVariationStatement({ n: 5, parent: 4, parentName: "Juice", label: "2L" }),
];

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}) => ({
  name,
  args,
  setup,
  now,
  ...actor,
});

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toListCase = (name: string, options: TCaseOptions & { query?: TJson } = {}) =>
  toCase(name, options.query === undefined ? {} : { query: options.query }, options);

const HIDDEN_AND_SHOWN = [CLEAR_PRODUCTS, toProductStatement({ n: 1, name: "Shown" }), toProductStatement({ n: 2, name: "Hidden", isActive: false })];

const toFilterCase = (name: string, query: TJson, actor = AS_OWNER) => toListCase(name, { query, actor, setup: HIDDEN_AND_SHOWN });

const NO_PERMISSION_RIDER = toOverrideStatements({ employeeId: RIDER_ID, effect: "remove", codes: ["trips.drive"] });
const VIEWING_RIDER = toOverrideStatements({ employeeId: RIDER_ID, effect: "grant", codes: ["inventory.view"] });

const FILTER_CASES = [
  toListCase("an inactive product is left out without a query", { setup: HIDDEN_AND_SHOWN }),
  toFilterCase("includeInactive yes shows the inactive product", { includeInactive: "yes" }),
  toFilterCase("includeInactive no leaves the inactive product out", { includeInactive: "no" }),
  toFilterCase("includeInactive as an empty text", { includeInactive: "" }),
  toFilterCase("includeInactive null", { includeInactive: null }),
  toFilterCase("includeInactive true is refused", { includeInactive: true }),
  toFilterCase("includeInactive maybe is refused", { includeInactive: "maybe" }),
  toFilterCase("a null query", null),
  toFilterCase("a list as the query", ["yes"]),
  toFilterCase("the owner lists with an empty query", {}),
  ...STAFF_ACTORS.flatMap(({ role, actor }) => [
    toFilterCase(`a ${role} lists with an empty query`, {}, actor),
    toFilterCase(`a ${role} may not include inactive products`, { includeInactive: "yes" }, actor),
    ...(role === "cashier" ? [toFilterCase("a bad value answers before the permission check", { includeInactive: "maybe" }, actor)] : []),
  ]),
  toListCase("a rider granted inventory.view includes inactive products", {
    query: { includeInactive: "yes" },
    setup: [...HIDDEN_AND_SHOWN, ...VIEWING_RIDER],
    actor: { actorId: RIDER_ID, workspace: "rider" },
  }),
  toListCase("a rider granted inventory.view needs no workspace", {
    query: { includeInactive: "yes" },
    setup: [...HIDDEN_AND_SHOWN, ...VIEWING_RIDER],
    actor: { actorId: RIDER_ID },
  }),
  toListCase("an employee without any permission lists active products", {
    query: {},
    setup: [...HIDDEN_AND_SHOWN, ...NO_PERMISSION_RIDER],
    actor: { actorId: RIDER_ID, workspace: "rider" },
  }),
];

const ONE_PRODUCT = [CLEAR_PRODUCTS, toProductStatement({ n: 1 })];

const toPricedSetup = (prices: readonly { amount: number; from: string }[]) => [
  ...ONE_PRODUCT,
  ...prices.map(({ amount, from }) => toPriceStatement({ n: 1, amount, from })),
];

const MIDNIGHT_PRICES = [
  { amount: 100, from: "2026-06-01T00:00:00.000Z" },
  { amount: 200, from: MIDNIGHT },
];

const TWO_PRODUCT_MIDNIGHT = [
  ...toPricedSetup(MIDNIGHT_PRICES),
  toProductStatement({ n: 2 }),
  toPriceStatement({ n: 2, amount: 300, from: "2026-06-01T00:00:00.000Z" }),
  toPriceStatement({ n: 2, amount: 400, from: MIDNIGHT }),
];

const PRICE_CASES = [
  toListCase("a price that starts exactly now is current", { setup: toPricedSetup([{ amount: 100, from: NOW }]) }),
  toListCase("a price that starts one millisecond later is upcoming", {
    setup: toPricedSetup([
      { amount: 100, from: "2026-06-01T00:00:00.000Z" },
      { amount: 200, from: "2026-06-15T04:00:00.001Z" },
    ]),
  }),
  toListCase("a product with no price", { setup: ONE_PRODUCT }),
  toListCase("a product with only a future price", { setup: toPricedSetup([{ amount: 100, from: "2026-07-01T00:00:00.000Z" }]) }),
  toListCase("three upcoming prices come back oldest first", {
    setup: toPricedSetup([
      { amount: 300, from: "2026-09-01T00:00:00.000Z" },
      { amount: 100, from: "2026-07-01T00:00:00.000Z" },
      { amount: 200, from: "2026-08-01T00:00:00.000Z" },
    ]),
  }),
  toListCase("the later of two prices on one Manila day wins", {
    setup: toPricedSetup([
      { amount: 200, from: "2026-06-15T02:00:00.000Z" },
      { amount: 100, from: "2026-06-14T17:00:00.000Z" },
    ]),
  }),
  toListCase("one millisecond before Manila midnight the old price is current", { setup: toPricedSetup(MIDNIGHT_PRICES), now: BEFORE_MIDNIGHT }),
  toListCase("at Manila midnight the new price is current", { setup: toPricedSetup(MIDNIGHT_PRICES), now: MIDNIGHT }),
  toListCase("two products keep their own prices before midnight", { setup: TWO_PRODUCT_MIDNIGHT, now: BEFORE_MIDNIGHT }),
  toListCase("two products keep their own prices at midnight", { setup: TWO_PRODUCT_MIDNIGHT, now: MIDNIGHT }),
];

const INACTIVE_PARENT = [
  CLEAR_PRODUCTS,
  toProductStatement({ n: 1, name: "Water", isActive: false }),
  toProductStatement({ n: 2, name: "Between", createdAt: LATER_SETUP_TIME }),
  toVariationStatement({ n: 3, parent: 1, label: "1L", createdAt: LATEST_SETUP_TIME }),
];

const ORDER_CASES = [
  toListCase("two products with one creation time come back by id", {
    setup: [CLEAR_PRODUCTS, toProductStatement({ n: 2 }), toProductStatement({ n: 1 })],
  }),
  toListCase("a variation older than its parent still follows it", {
    setup: [
      CLEAR_PRODUCTS,
      toProductStatement({ n: 2, name: "Water", createdAt: LATEST_SETUP_TIME }),
      toVariationStatement({ n: 1, parent: 2, label: "1L", createdAt: SETUP_TIME }),
      toProductStatement({ n: 3, name: "Between", createdAt: LATER_SETUP_TIME }),
    ],
  }),
  toListCase("two variations with one creation time come back by id", {
    setup: [
      CLEAR_PRODUCTS,
      toProductStatement({ n: 1, name: "Water" }),
      toVariationStatement({ n: 3, parent: 1, label: "B", createdAt: LATER_SETUP_TIME }),
      toVariationStatement({ n: 2, parent: 1, label: "A", createdAt: LATER_SETUP_TIME }),
    ],
  }),
  toListCase("two parents with one creation time keep their groups together", {
    setup: [
      CLEAR_PRODUCTS,
      toProductStatement({ n: 12, name: "Juice" }),
      toProductStatement({ n: 11, name: "Water" }),
      toVariationStatement({ n: 13, parent: 12, parentName: "Juice", label: "1L", createdAt: LATER_SETUP_TIME }),
      toVariationStatement({ n: 14, parent: 11, label: "1L", createdAt: LATEST_SETUP_TIME }),
      toVariationStatement({ n: 15, parent: 12, parentName: "Juice", label: "2L", createdAt: LATEST_SETUP_TIME }),
      toVariationStatement({ n: 16, parent: 11, label: "2L", createdAt: LATER_SETUP_TIME }),
    ],
  }),
  toListCase("an active variation of an inactive parent stays in its place", { setup: INACTIVE_PARENT }),
  toListCase("an inactive parent and its variation with inactive products shown", { query: { includeInactive: "yes" }, setup: INACTIVE_PARENT }),
];

const toPricesCase = (name: string, productId: TJson, setup: readonly string[] = WATER) => toCase(name, { product_id: productId }, { setup });

const PRICE_LIST_CASES = [
  toPricesCase("an inactive product still lists its prices", toProductId(1), [
    toProductStatement({ n: 1, isActive: false }),
    toPriceStatement({ n: 1, amount: 5, from: NOW }),
  ]),
  toPricesCase("past, current and future prices come back newest first", toProductId(1), [
    ...WATER,
    toPriceStatement({ n: 1, amount: 4000, from: "2026-07-01T00:00:00.000Z" }),
    toPriceStatement({ n: 1, amount: 3500, from: NOW }),
    toProductStatement({ n: 2 }),
    toPriceStatement({ n: 2, amount: 9999, from: NOW }),
  ]),
  toPricesCase("a product with no price has an empty list", toProductId(1), ONE_PRODUCT),
  toPricesCase("an unknown product", UNKNOWN_PRODUCT_ID),
  toPricesCase("an unknown product id in capitals is answered in lower case", UNKNOWN_PRODUCT_ID.toUpperCase()),
  toPricesCase("a known product id in capitals", toProductId(1).toUpperCase()),
  toPricesCase("a null product id", null),
];

const toCreateCase = (name: string, body: TJson, setup: readonly string[] = []) => toCase(name, { body }, { setup });

const NEW_PRODUCT: TJsonObject = { name: "Mineral water", kind: "bottled", price: 2500 };

const toFieldCase = (name: string, changes: TJsonObject) => toCreateCase(name, { ...NEW_PRODUCT, ...changes });

const CREATE_PRODUCT_CASES = [
  ...["refill", "container", "bottled", "other"].map((kind) => toFieldCase(`a ${kind} product`, { kind })),
  toFieldCase("a product with a round container", { containerType: "round" }),
  toFieldCase("a product with a slim container", { containerType: "slim" }),
  toFieldCase("a product with containerType null is refused", { containerType: null }),
  toFieldCase("spaces and no-break spaces around the name are trimmed", { name: "  \u00a0 Ice block \u00a0 " }),
  toFieldCase("a name of 255 emoji", { name: EMOJI.repeat(255) }),
  toFieldCase("a name of 256 emoji is refused", { name: EMOJI.repeat(256) }),
  toCreateCase("a container type without a row", { ...NEW_PRODUCT, containerType: "slim" }, [DELETE_SLIM_TYPE]),
  toCreateCase("a missing name", { kind: "other", price: 1 }),
  toFieldCase("a name of only spaces", { name: "   " }),
  toFieldCase("a number as the name", { name: 5 }),
  toCreateCase("a missing kind", { name: "Ice", price: 1 }),
  toFieldCase("an unknown kind", { kind: "water" }),
  toFieldCase("a number as the kind", { kind: 1 }),
  toFieldCase("an unknown container type", { containerType: "tiny" }),
  toFieldCase("a number as the container type", { containerType: 1 }),
  toCreateCase("a missing price", { name: "Ice", kind: "other" }),
  toFieldCase("a text price", { price: "100" }),
  toFieldCase("a fraction price", { price: 1.5 }),
  toFieldCase("a price of minus one", { price: -1 }),
  toFieldCase("a price of zero", { price: 0 }),
  toFieldCase("the highest price", { price: 2_147_483_647 }),
  toFieldCase("one above the highest price", { price: 2_147_483_648 }),
  toFieldCase("the lowest price", { price: -2_147_483_648 }),
  toFieldCase("one below the lowest price", { price: -2_147_483_649 }),
  toFieldCase("a bad name and a bad price name the first field", { name: "", price: "x" }),
  toFieldCase("a bad kind and a bad container type name the first field", { kind: "water", containerType: "tiny" }),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "Ice"),
  toCreateCase("a null body", null),
];

const toPriceCase = (name: string, body: TJson, { productId = toProductId(1), setup = WATER }: { productId?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { product_id: productId, body }, { setup });

const toInstantCase = (name: string, effectiveFrom: TJson) => toPriceCase(name, { amount: 4200, effectiveFrom });

const toAmountCase = (name: string, amount: TJson) => toPriceCase(name, { amount, effectiveFrom: NOW });

const toTextOfLength = (length: number) => `2026-07-01T00:00:00.${"1".repeat(length - 21)}Z`;

const GOOD_PRICE: TJsonObject = { amount: 4200, effectiveFrom: "2026-07-01T00:00:00.000Z" };

const CREATE_PRICE_CASES = [
  toInstantCase("a new future price", "2026-07-01T00:00:00.000Z"),
  toInstantCase("the same instant again replaces the amount", "2026-01-01T00:00:00.000Z"),
  toInstantCase("a past price", "2025-12-01T00:00:00.000Z"),
  toInstantCase("a price from exactly now", NOW),
  toInstantCase("a fraction past the millisecond is cut", "2026-07-01T00:00:00.1239Z"),
  toInstantCase("seven nines round up to the next second", "2026-07-01T00:00:00.9999999Z"),
  toInstantCase("a fraction below the microsecond rounding stays", "2026-07-01T00:00:00.9999994Z"),
  toInstantCase("a time without seconds", "2026-07-01T00:00Z"),
  toInstantCase("a time with an offset", "2026-07-01T00:00:00+08:00"),
  toInstantCase("a lowercase z", "2026-07-01T00:00:00z"),
  toInstantCase("30 February", "2026-02-30T00:00:00Z"),
  toInstantCase("29 February of a leap year", "2028-02-29T00:00:00Z"),
  toInstantCase("29 February of a normal year", "2027-02-29T00:00:00Z"),
  toInstantCase("year 0000", "0000-01-01T00:00:00Z"),
  toInstantCase("year 0001", "0001-01-01T00:00:00Z"),
  toInstantCase("year 9999", "9999-12-31T23:59:59Z"),
  toInstantCase("hour 24", "2026-07-01T24:00:00Z"),
  toInstantCase("second 60", "2026-07-01T00:00:60Z"),
  toInstantCase("a text of 149 characters", toTextOfLength(149)),
  toInstantCase("a text of 150 characters", toTextOfLength(150)),
  toInstantCase("a number as the time", 20_260_701),
  toInstantCase("a null time", null),
  toAmountCase("an amount of minus one", -1),
  toAmountCase("an amount of zero", 0),
  toAmountCase("the highest amount", 2_147_483_647),
  toAmountCase("one above the highest amount", 2_147_483_648),
  toAmountCase("a fraction amount", 1.5),
  toAmountCase("a text amount", "100"),
  toPriceCase("a list as the body", []),
  toPriceCase("a null body", null),
  toPriceCase("an unknown product with a good body", GOOD_PRICE, { productId: UNKNOWN_PRODUCT_ID }),
  toPriceCase("an unknown product with a bad body reports the body", { ...GOOD_PRICE, amount: "x" }, { productId: UNKNOWN_PRODUCT_ID }),
  toPriceCase("a product id in capitals is answered in lower case", GOOD_PRICE, { productId: toProductId(1).toUpperCase() }),
  toPriceCase("a null product id", GOOD_PRICE, { productId: null }),
  toPriceCase("a price for a variation", GOOD_PRICE, { productId: toProductId(2), setup: FAMILY }),
];

const USAGES = [toUsageStatement({ n: 1, consumable: 1, qty: 1 }), toUsageStatement({ n: 1, consumable: 2, qty: 2.5 })];

const toVariationCase = (name: string, body: TJson, { productId = toProductId(1), setup = FAMILY }: { productId?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { product_id: productId, body }, { setup });

const toLabelCase = (name: string, label: TJson, options?: { productId?: TJson; setup?: readonly string[] }) =>
  toVariationCase(name, { label, price: 1200 }, options);

const toLongNameSetup = (parentName: string) => [toProductStatement({ n: 1, name: parentName })];

const PARENT_OF_LONG_LABEL = [toProductStatement({ n: 1, name: "p".repeat(200) }), toProductStatement({ n: 3, name: "b", parent: 1, label: "l".repeat(100) })];

const CREATE_VARIATION_CASES = [
  toLabelCase("a label that is both taken and too long is refused as too long", "l".repeat(100), { setup: PARENT_OF_LONG_LABEL }),
  toLabelCase("a parent with two usages copies both", "2L", { setup: [...FAMILY, ...USAGES] }),
  toLabelCase("a parent without usages", "2L"),
  toLabelCase("the label is trimmed", "  \u00a0 2L \u00a0 "),
  toLabelCase("the label of a sibling in another case", "1l"),
  toLabelCase("an accented label in another case", "é", { setup: [...WATER, toVariationStatement({ n: 2, parent: 1, label: "É" })] }),
  toLabelCase("the same label under another parent", "2L"),
  toLabelCase("the label of an inactive sibling is still taken", "1L", {
    setup: [...WATER, toVariationStatement({ n: 2, parent: 1, label: "1L", isActive: false })],
  }),
  toLabelCase("a name of 255 characters with emoji", EMOJI.repeat(152), { setup: toLongNameSetup(EMOJI.repeat(100)) }),
  toLabelCase("a name of 256 characters with emoji", EMOJI.repeat(153), { setup: toLongNameSetup(EMOJI.repeat(100)) }),
  toLabelCase("a variation cannot have variations", "2L", { productId: toProductId(2) }),
  toLabelCase("a variation as parent answers before the length rule", "x".repeat(255), { productId: toProductId(2) }),
  toLabelCase("an inactive parent gets an active variation", "2L", { setup: [toProductStatement({ n: 1, name: "Water", isActive: false })] }),
  toLabelCase("an empty label", ""),
  toLabelCase("a label of 256 characters", "x".repeat(256)),
  toLabelCase("a number as the label", 1),
  toVariationCase("a text price", { label: "2L", price: "100" }),
  toVariationCase("a fraction price", { label: "2L", price: 1.5 }),
  toVariationCase("a missing price", { label: "2L" }),
  toVariationCase("a negative price is accepted", { label: "2L", price: -1 }),
  toVariationCase("a list as the body", []),
  toVariationCase("a null body", null),
  toLabelCase("an unknown product", "2L", { productId: UNKNOWN_PRODUCT_ID }),
  toLabelCase("an unknown product with a bad body reports the body", "", { productId: UNKNOWN_PRODUCT_ID }),
  toLabelCase("a parent id in capitals is answered in lower case", "2L", { productId: toProductId(1).toUpperCase() }),
  toLabelCase("a null product id", "2L", { productId: null }),
];

const toUpdateCase = (name: string, body: TJson, { id = toProductId(1), setup = WATER }: { id?: TJson; setup?: readonly string[] } = {}) =>
  toCase(name, { id, body }, { setup });

const LONG_LABEL = EMOJI.repeat(50);

const WITH_LONG_CHILD = [...WATER, toVariationStatement({ n: 2, parent: 1, label: "1L" }), toVariationStatement({ n: 3, parent: 1, label: LONG_LABEL })];

const PRODUCT_UPDATE_CASES = [
  toUpdateCase("an unknown product answers before a missing type row", { containerType: "slim" }, { id: UNKNOWN_PRODUCT_ID, setup: [DELETE_SLIM_TYPE] }),
  toUpdateCase(
    "a rename reaches an inactive child",
    { name: "Purified water" },
    {
      setup: [...WATER, toVariationStatement({ n: 2, parent: 1, label: "1L", isActive: false })],
    }
  ),
  toUpdateCase(
    "a name that is too long for an inactive child is refused at 256",
    { name: EMOJI.repeat(203) },
    {
      setup: [...WATER, toVariationStatement({ n: 2, parent: 1, label: LONG_LABEL, isActive: false })],
    }
  ),
  toUpdateCase(
    "every field together gives the children the new name and keeps their other fields",
    { name: "Purified water", kind: "container", containerType: "slim", active: false },
    { setup: FAMILY }
  ),
  toUpdateCase("an empty body writes nothing", {}),
  toUpdateCase("only the name", { name: "Purified water" }),
  toUpdateCase("only the kind", { kind: "bottled" }),
  toUpdateCase("only the container type", { containerType: "slim" }),
  toUpdateCase("only active", { active: false }),
  toUpdateCase("every field together", { name: "Purified water", kind: "container", containerType: "slim", active: false }),
  toUpdateCase("the same values again keep updatedAt", { name: "Water", kind: "refill", containerType: "round", active: true }),
  toUpdateCase("a rename reaches the two children of this product only", { name: "Purified water" }, { setup: FAMILY }),
  toUpdateCase("a name that fits the longest child at 255", { name: EMOJI.repeat(202) }, { setup: WITH_LONG_CHILD }),
  toUpdateCase("a name that passes the longest child at 256", { name: EMOJI.repeat(203) }, { setup: WITH_LONG_CHILD }),
  toUpdateCase(
    "a label on a product that is not a variation wins over the long name",
    { name: EMOJI.repeat(203), variationLabel: "2L" },
    {
      setup: WITH_LONG_CHILD,
    }
  ),
  toUpdateCase("containerType null clears the type", { containerType: null }),
  toUpdateCase("an absent containerType keeps the type", { active: true, name: "Water refill" }),
  toUpdateCase("a container type without a row", { containerType: "slim" }, { setup: [...WATER, DELETE_SLIM_TYPE] }),
  toUpdateCase(
    "a missing type row answers before the name rule",
    { name: EMOJI.repeat(203), containerType: "slim" },
    {
      setup: [...WITH_LONG_CHILD, DELETE_SLIM_TYPE],
    }
  ),
  toUpdateCase(
    "a missing type row answers before the label rule",
    { variationLabel: "2L", containerType: "slim" },
    {
      setup: [...WATER, DELETE_SLIM_TYPE],
    }
  ),
  toUpdateCase("active null", { active: null }),
  toUpdateCase("kind and active do not reach the children", { kind: "other", active: false }, { setup: FAMILY }),
  toUpdateCase("an empty name", { name: "" }),
  toUpdateCase("a name of 256 characters", { name: "x".repeat(256) }),
  toUpdateCase("a number as the name", { name: 5 }),
  toUpdateCase("a null name", { name: null }),
  toUpdateCase("an unknown kind", { kind: "water" }),
  toUpdateCase("a null kind", { kind: null }),
  toUpdateCase("an unknown container type", { containerType: "tiny" }),
  toUpdateCase("a number as the container type", { containerType: 1 }),
  toUpdateCase("an empty label", { variationLabel: "" }),
  toUpdateCase("a null label", { variationLabel: null }),
  toUpdateCase("a number as the label", { variationLabel: 1 }),
  toUpdateCase("a label of 256 characters", { variationLabel: "x".repeat(256) }),
  toUpdateCase("a text as active", { active: "yes" }),
  toUpdateCase("a list as the body", []),
  toUpdateCase("a text as the body", "Water"),
  toUpdateCase("a null body", null),
  toUpdateCase("an unknown product with a good body", { name: "Ice" }, { id: UNKNOWN_PRODUCT_ID }),
  toUpdateCase("an unknown product with a bad body reports the body", { name: "" }, { id: UNKNOWN_PRODUCT_ID }),
  toUpdateCase("a product id in capitals", { name: "Ice" }, { id: toProductId(1).toUpperCase() }),
  toUpdateCase("a null product id", { name: "Ice" }, { id: null }),
];

const toChildCase = (name: string, body: TJson, setup: readonly string[] = FAMILY) => toUpdateCase(name, body, { id: toProductId(2), setup });

const OUT_OF_STEP = [...WATER, toProductStatement({ n: 2, name: "Stale name", parent: 1, label: "1L" })];

const TOO_LONG_STORED = [
  toProductStatement({ n: 1, name: "p".repeat(200) }),
  toProductStatement({ n: 2, name: "p".repeat(100), parent: 1, label: "l".repeat(100) }),
];

const VARIATION_UPDATE_CASES = [
  toChildCase("a missing type row is refused for a variation too", { containerType: "slim" }, [...FAMILY, DELETE_SLIM_TYPE]),
  toChildCase("with both the length rule and the duplicate label rule broken the length rule wins", { variationLabel: "l".repeat(100) }, [
    ...PARENT_OF_LONG_LABEL,
    toProductStatement({ n: 2, name: "a", parent: 1, label: "a" }),
  ]),
  toChildCase("a variation gets a new label and name", { variationLabel: "1.5L" }),
  toChildCase("a variation keeps its own label in another case", { variationLabel: "1l" }),
  toChildCase("a variation takes the label of a sibling", { variationLabel: "500ML" }),
  toChildCase("a variation takes a label used under another parent", { variationLabel: "2L" }),
  toChildCase("a variation cannot be renamed", { name: "Other" }),
  toChildCase("the name rule answers before the duplicate label", { name: "Other", variationLabel: "500mL" }),
  toChildCase("a variation label that makes the name too long", { variationLabel: "x".repeat(255) }),
  toChildCase("an empty update of a variation", {}),
  toChildCase("an empty update leaves a stored name that is out of step", {}, OUT_OF_STEP),
  toChildCase("a change of active repairs a stored name that is out of step", { active: false }, OUT_OF_STEP),
  toChildCase("an empty update fails on a stored label that is too long", {}, TOO_LONG_STORED),
  toChildCase("a variation clears its container type", { containerType: null }),
  toChildCase("a variation changes its kind", { kind: "bottled" }),
];

const OTHER_PRODUCT = [toProductStatement({ n: 4, name: "Juice" })];

const toPriceCall = (n: number, body: TJsonObject) => toCall("create_price", { product_id: toProductId(n), body });

const toVariationCall = (label: string) => toCall("create_variation", { product_id: toProductId(1), body: { label, price: 1200 } });

const toUpdateCall = (n: number, body: TJsonObject) => toCall("update_product", { id: toProductId(n), body });

const FIRST_PRICE = toPriceCall(1, { amount: 100, effectiveFrom: "2026-07-01T00:00:00.000Z" });

export const productCases: TCasesByFunction = {
  list_products: {
    ...rpcContract.list_products,
    races: [],
    cases: [...FILTER_CASES, ...PRICE_CASES, ...ORDER_CASES],
  },
  list_product_prices: {
    ...rpcContract.list_product_prices,
    races: [],
    cases: PRICE_LIST_CASES,
  },
  create_product: {
    ...rpcContract.create_product,
    cases: CREATE_PRODUCT_CASES,
    races: [],
  },
  create_price: {
    ...rpcContract.create_price,
    cases: CREATE_PRICE_CASES,
    races: [
      {
        name: "the same product and instant with another amount",
        setup: WATER,
        first: FIRST_PRICE,
        second: toPriceCall(1, { amount: 200, effectiveFrom: "2026-07-01T00:00:00.000Z" }),
      },
      {
        name: "the same product with another instant",
        setup: WATER,
        first: FIRST_PRICE,
        second: toPriceCall(1, { amount: 200, effectiveFrom: "2026-08-01T00:00:00.000Z" }),
      },
      {
        name: "another product does not wait",
        setup: [...WATER, ...OTHER_PRODUCT],
        first: FIRST_PRICE,
        second: toPriceCall(4, { amount: 200, effectiveFrom: "2026-07-01T00:00:00.000Z" }),
      },
      { name: "a product is deactivated before it gets a price", setup: WATER, first: toUpdateCall(1, { active: false }), second: FIRST_PRICE },
    ],
  },
  create_variation: {
    ...rpcContract.create_variation,
    cases: CREATE_VARIATION_CASES,
    races: [
      { name: "the same label in another case", setup: WATER, first: toVariationCall("Big"), second: toVariationCall("BIG") },
      { name: "two labels under one parent", setup: WATER, first: toVariationCall("Big"), second: toVariationCall("Small") },
      {
        name: "the parent is renamed before a variation is added",
        setup: WATER,
        first: toUpdateCall(1, { name: "Purified water" }),
        second: toVariationCall("Big"),
      },
      {
        name: "a sibling takes the label before a variation uses it",
        setup: FAMILY,
        first: toUpdateCall(2, { variationLabel: "Big" }),
        second: toVariationCall("Big"),
      },
      {
        name: "a sibling leaves the label before a variation uses it",
        setup: FAMILY,
        first: toUpdateCall(2, { variationLabel: "Big" }),
        second: toVariationCall("1L"),
      },
    ],
  },
  update_product: {
    ...rpcContract.update_product,
    cases: [...PRODUCT_UPDATE_CASES, ...VARIATION_UPDATE_CASES],
    races: [
      { name: "two renames of one parent", setup: FAMILY, first: toUpdateCall(1, { name: "First" }), second: toUpdateCall(1, { name: "Second" }) },
      {
        name: "a variation is added before the parent is renamed",
        setup: WATER,
        first: toVariationCall("Big"),
        second: toUpdateCall(1, { name: "Purified water" }),
      },
      {
        name: "the parent is renamed before a child is relabelled",
        setup: FAMILY,
        first: toUpdateCall(1, { name: "Purified water" }),
        second: toUpdateCall(2, { variationLabel: "Big" }),
      },
      {
        name: "a child is relabelled before the parent is renamed",
        setup: FAMILY,
        first: toUpdateCall(2, { variationLabel: "Big" }),
        second: toUpdateCall(1, { name: "Purified water" }),
      },
      {
        name: "a child label grows before a rename that fitted the old label",
        setup: FAMILY,
        first: toUpdateCall(2, { variationLabel: "x".repeat(100) }),
        second: toUpdateCall(1, { name: "n".repeat(200) }),
      },
      {
        name: "two siblings take one label",
        setup: FAMILY,
        first: toUpdateCall(2, { variationLabel: "Big" }),
        second: toUpdateCall(3, { variationLabel: "Big" }),
      },
      {
        name: "two siblings take different labels",
        setup: FAMILY,
        first: toUpdateCall(2, { variationLabel: "Big" }),
        second: toUpdateCall(3, { variationLabel: "Small" }),
      },
    ],
  },
};
