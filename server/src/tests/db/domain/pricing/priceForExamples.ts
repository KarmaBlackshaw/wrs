import type { TCustomerType } from "@wrs/contract/pricing";

export const AT = "2030-06-15T00:00:00.000Z";

const AFTER_AT = "2030-06-15T00:00:00.001Z";
const EARLIER = "2030-01-01T00:00:00.000Z";
const LATER = "2030-03-01T00:00:00.000Z";
const LATEST = "2030-05-01T00:00:00.000Z";
const FUTURE = "2030-09-01T00:00:00.000Z";

type TPriceExample = { amount: number; effectiveFrom: string };
type TTierExample = { customerType: TCustomerType | null; minQty: number; amount: number | null; effectiveFrom: string };
type TSpecialExample = { amount: number | null; effectiveFrom: string };

type TPriceForExample = {
  name: string;
  prices: TPriceExample[];
  tiers: TTierExample[];
  specials: TSpecialExample[];
  customerType: TCustomerType | undefined;
  qty: number;
  expected: number | null;
};

const price = (amount: number, effectiveFrom = EARLIER): TPriceExample => ({ amount, effectiveFrom });

const BASE = [price(3500)];

const tier = (customerType: TCustomerType | null, minQty: number, amount: number | null, effectiveFrom = EARLIER): TTierExample => ({
  customerType,
  minQty,
  amount,
  effectiveFrom,
});

const special = (amount: number | null, effectiveFrom = EARLIER): TSpecialExample => ({ amount, effectiveFrom });

const example = ({
  name,
  prices = BASE,
  tiers = [],
  specials = [],
  qty = 1,
  expected,
  ...buyer
}: Partial<TPriceForExample> & Pick<TPriceForExample, "name" | "expected">): TPriceForExample => ({
  name,
  prices,
  tiers,
  specials,
  customerType: "customerType" in buyer ? buyer.customerType : "retail",
  qty,
  expected,
});

export const PRICE_FOR_EXAMPLES = [
  example({ name: "no tiers or specials -> base", expected: 3500 }),
  example({ name: "no base price and no special -> none", prices: [], tiers: [tier(null, 2, 3000)], qty: 5, expected: null }),
  example({ name: "quantity below the tier minimum -> base", tiers: [tier(null, 10, 3200)], qty: 9, expected: 3500 }),
  example({ name: "quantity at the tier minimum -> tier", tiers: [tier(null, 10, 3200)], qty: 10, expected: 3200 }),
  example({ name: "wholesale tier for a wholesale customer", tiers: [tier("wholesale", 1, 3000)], customerType: "wholesale", expected: 3000 }),
  example({ name: "wholesale tier ignored for a retail customer", tiers: [tier("wholesale", 1, 3000)], expected: 3500 }),
  example({ name: "wholesale tier ignored without a customer", tiers: [tier("wholesale", 1, 3000)], customerType: undefined, expected: 3500 }),
  example({ name: "generic tier applies without a customer", tiers: [tier(null, 10, 3200)], customerType: undefined, qty: 10, expected: 3200 }),
  example({ name: "a tier above the base price never raises it", tiers: [tier(null, 2, 4000)], qty: 5, expected: 3500 }),
  example({
    name: "several tiers apply -> lowest",
    tiers: [tier(null, 10, 3200), tier("wholesale", 1, 3000), tier("wholesale", 20, 2900)],
    customerType: "wholesale",
    qty: 12,
    expected: 3000,
  }),
  example({ name: "tier not yet effective is ignored", tiers: [tier(null, 2, 3000, FUTURE)], qty: 5, expected: 3500 }),
  example({ name: "newer tier version replaces the older one", tiers: [tier(null, 2, 3000), tier(null, 2, 3400, LATER)], qty: 5, expected: 3400 }),
  example({ name: "withdrawn tier no longer applies", tiers: [tier(null, 2, 3000), tier(null, 2, null, LATER)], qty: 5, expected: 3500 }),
  example({
    name: "special price beats a lower wholesale tier",
    tiers: [tier("wholesale", 1, 3000)],
    specials: [special(3300)],
    customerType: "wholesale",
    expected: 3300,
  }),
  example({ name: "special price may exceed the base price", specials: [special(4000)], expected: 4000 }),
  example({ name: "special price of 0 is a price, not absent", specials: [special(0)], expected: 0 }),
  example({ name: "special price not yet effective is ignored", specials: [special(3300, FUTURE)], expected: 3500 }),
  example({
    name: "withdrawn special price falls back to the tier price",
    tiers: [tier(null, 2, 3200)],
    specials: [special(3300), special(null, LATER)],
    qty: 5,
    expected: 3200,
  }),
  example({ name: "special price needs no base price", prices: [], specials: [special(3300)], expected: 3300 }),
  example({ name: "quantity above the tier minimum -> tier", tiers: [tier(null, 10, 3200)], qty: 11, expected: 3200 }),
  example({ name: "retail tier for a retail customer", tiers: [tier("retail", 1, 3100)], expected: 3100 }),
  example({ name: "retail tier ignored for a wholesale customer", tiers: [tier("retail", 1, 3100)], customerType: "wholesale", expected: 3500 }),
  example({ name: "retail tier ignored without a customer", tiers: [tier("retail", 1, 3100)], customerType: undefined, expected: 3500 }),
  example({ name: "base price from exactly the instant", prices: [price(3500), price(3600, AT)], expected: 3600 }),
  example({ name: "tier from exactly the instant", tiers: [tier(null, 2, 3000, AT)], qty: 5, expected: 3000 }),
  example({ name: "special price from exactly the instant", specials: [special(3300, AT)], expected: 3300 }),
  example({ name: "base price from 1 ms after the instant", prices: [price(3500), price(3600, AFTER_AT)], expected: 3500 }),
  example({ name: "tier from 1 ms after the instant", tiers: [tier(null, 2, 3000, AFTER_AT)], qty: 5, expected: 3500 }),
  example({ name: "special price from 1 ms after the instant", specials: [special(3300, AFTER_AT)], expected: 3500 }),
  example({
    name: "a removed tier at 10 while a tier at 5 still applies",
    tiers: [tier(null, 5, 3300), tier(null, 10, 3000), tier(null, 10, null, LATER)],
    qty: 12,
    expected: 3300,
  }),
  example({
    name: "the everyone tier removed, the wholesale tier with the same minimum stays",
    tiers: [tier(null, 2, 3000), tier(null, 2, null, LATER), tier("wholesale", 2, 3200)],
    customerType: "wholesale",
    qty: 5,
    expected: 3200,
  }),
  example({
    name: "a tier removed and then set again",
    tiers: [tier(null, 2, 3000), tier(null, 2, null, LATER), tier(null, 2, 3100, LATEST)],
    qty: 5,
    expected: 3100,
  }),
  example({ name: "a future removal of a tier", tiers: [tier(null, 2, 3000), tier(null, 2, null, FUTURE)], qty: 5, expected: 3000 }),
  example({ name: "a future removal of a customer price", specials: [special(3300), special(null, FUTURE)], expected: 3300 }),
  example({ name: "a newer customer price replaces a lower older one", specials: [special(3000), special(3400, LATER)], expected: 3400 }),
  example({
    name: "a removed customer price without a base price, with a tier",
    prices: [],
    tiers: [tier(null, 2, 3000)],
    specials: [special(3300), special(null, LATER)],
    qty: 5,
    expected: null,
  }),
  example({
    name: "a customer price on a product without a base price, with a tier",
    prices: [],
    tiers: [tier(null, 2, 3000)],
    specials: [special(3300)],
    qty: 5,
    expected: 3300,
  }),
  example({ name: "a tier of 0", tiers: [tier(null, 2, 0)], qty: 5, expected: 0 }),
  example({ name: "a negative base price below a tier", prices: [price(-100)], tiers: [tier(null, 2, 3000)], qty: 5, expected: -100 }),
  example({
    name: "wholesale customer with a lower everyone tier and a higher wholesale tier",
    tiers: [tier(null, 2, 3000), tier("wholesale", 2, 3200)],
    customerType: "wholesale",
    qty: 5,
    expected: 3000,
  }),
];
