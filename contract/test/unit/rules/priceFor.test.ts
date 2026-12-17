import { describe, expect, it } from "vitest";
import type { TCustomerType } from "../../../src/pricing.ts";
import { priceFor } from "../../../src/rules/priceFor.ts";

const AT = "2030-06-15T00:00:00.000Z";
const BASE = [{ amount: 3500, effectiveFrom: "2030-01-01T00:00:00.000Z" }];
const EARLIER = "2030-01-01T00:00:00.000Z";
const LATER = "2030-03-01T00:00:00.000Z";
const FUTURE = "2030-09-01T00:00:00.000Z";

type TTier = { customerType: TCustomerType | null; minQty: number; amount: number | null; effectiveFrom: string };
type TSpecial = { amount: number | null; effectiveFrom: string };

const tier = (customerType: TCustomerType | null, minQty: number, amount: number | null, effectiveFrom = EARLIER): TTier => ({
  customerType,
  minQty,
  amount,
  effectiveFrom,
});

const special = (amount: number | null, effectiveFrom = EARLIER): TSpecial => ({ amount, effectiveFrom });

const CASES: {
  name: string;
  prices: typeof BASE;
  tiers: TTier[];
  specials: TSpecial[];
  customerType: TCustomerType | undefined;
  qty: number;
  expected: number | undefined;
}[] = [
  { name: "no tiers or specials -> base", prices: BASE, tiers: [], specials: [], customerType: "retail", qty: 1, expected: 3500 },
  { name: "no base price and no special -> none", prices: [], tiers: [tier(null, 2, 3000)], specials: [], customerType: "retail", qty: 5, expected: undefined },
  {
    name: "quantity below the tier minimum -> base",
    prices: BASE,
    tiers: [tier(null, 10, 3200)],
    specials: [],
    customerType: "retail",
    qty: 9,
    expected: 3500,
  },
  { name: "quantity at the tier minimum -> tier", prices: BASE, tiers: [tier(null, 10, 3200)], specials: [], customerType: "retail", qty: 10, expected: 3200 },
  {
    name: "wholesale tier for a wholesale customer",
    prices: BASE,
    tiers: [tier("wholesale", 1, 3000)],
    specials: [],
    customerType: "wholesale",
    qty: 1,
    expected: 3000,
  },
  {
    name: "wholesale tier ignored for a retail customer",
    prices: BASE,
    tiers: [tier("wholesale", 1, 3000)],
    specials: [],
    customerType: "retail",
    qty: 1,
    expected: 3500,
  },
  {
    name: "wholesale tier ignored without a customer",
    prices: BASE,
    tiers: [tier("wholesale", 1, 3000)],
    specials: [],
    customerType: undefined,
    qty: 1,
    expected: 3500,
  },
  {
    name: "generic tier applies without a customer",
    prices: BASE,
    tiers: [tier(null, 10, 3200)],
    specials: [],
    customerType: undefined,
    qty: 10,
    expected: 3200,
  },
  {
    name: "a tier above the base price never raises it",
    prices: BASE,
    tiers: [tier(null, 2, 4000)],
    specials: [],
    customerType: "retail",
    qty: 5,
    expected: 3500,
  },
  {
    name: "several tiers apply -> lowest",
    prices: BASE,
    tiers: [tier(null, 10, 3200), tier("wholesale", 1, 3000), tier("wholesale", 20, 2900)],
    specials: [],
    customerType: "wholesale",
    qty: 12,
    expected: 3000,
  },
  {
    name: "tier not yet effective is ignored",
    prices: BASE,
    tiers: [tier(null, 2, 3000, FUTURE)],
    specials: [],
    customerType: "retail",
    qty: 5,
    expected: 3500,
  },
  {
    name: "newer tier version replaces the older one",
    prices: BASE,
    tiers: [tier(null, 2, 3000, EARLIER), tier(null, 2, 3400, LATER)],
    specials: [],
    customerType: "retail",
    qty: 5,
    expected: 3400,
  },
  {
    name: "withdrawn tier no longer applies",
    prices: BASE,
    tiers: [tier(null, 2, 3000, EARLIER), tier(null, 2, null, LATER)],
    specials: [],
    customerType: "retail",
    qty: 5,
    expected: 3500,
  },
  {
    name: "special price beats a lower wholesale tier",
    prices: BASE,
    tiers: [tier("wholesale", 1, 3000)],
    specials: [special(3300)],
    customerType: "wholesale",
    qty: 1,
    expected: 3300,
  },
  { name: "special price may exceed the base price", prices: BASE, tiers: [], specials: [special(4000)], customerType: "retail", qty: 1, expected: 4000 },
  { name: "special price of 0 is a price, not absent", prices: BASE, tiers: [], specials: [special(0)], customerType: "retail", qty: 1, expected: 0 },
  {
    name: "special price not yet effective is ignored",
    prices: BASE,
    tiers: [],
    specials: [special(3300, FUTURE)],
    customerType: "retail",
    qty: 1,
    expected: 3500,
  },
  {
    name: "withdrawn special price falls back to the tier price",
    prices: BASE,
    tiers: [tier(null, 2, 3200)],
    specials: [special(3300, EARLIER), special(null, LATER)],
    customerType: "retail",
    qty: 5,
    expected: 3200,
  },
  { name: "special price needs no base price", prices: [], tiers: [], specials: [special(3300)], customerType: "retail", qty: 1, expected: 3300 },
];

describe("priceFor", () => {
  it.each(CASES)("$name", ({ prices, tiers, specials, customerType, qty, expected }) => {
    expect(priceFor({ prices, tiers, specials, customerType, qty, at: AT })).toBe(expected);
  });
});
