import { describe, expect, it } from "vitest";
import { priceAt } from "../../../src/rules/priceAt.ts";

const AT = "2030-06-15T00:00:00.000Z";

const CASES = [
  { name: "no prices", prices: [], at: AT, expected: undefined },
  { name: "only a future price", prices: [{ amount: 25, effectiveFrom: "2030-06-15T00:00:00.001Z" }], at: AT, expected: undefined },
  { name: "price effective exactly at the instant counts", prices: [{ amount: 25, effectiveFrom: AT }], at: AT, expected: 25 },
  {
    name: "between two prices picks the earlier",
    prices: [
      { amount: 20, effectiveFrom: "2030-01-01T00:00:00.000Z" },
      { amount: 25, effectiveFrom: "2030-09-01T00:00:00.000Z" },
    ],
    at: AT,
    expected: 20,
  },
  {
    name: "after both picks the latest, input order irrelevant",
    prices: [
      { amount: 25, effectiveFrom: "2030-03-01T00:00:00.000Z" },
      { amount: 20, effectiveFrom: "2030-01-01T00:00:00.000Z" },
    ],
    at: AT,
    expected: 25,
  },
  { name: "a price of 0 is a price, not absent", prices: [{ amount: 0, effectiveFrom: "2030-01-01T00:00:00.000Z" }], at: AT, expected: 0 },
  {
    name: "one millisecond before the first price",
    prices: [{ amount: 20, effectiveFrom: AT }],
    at: "2030-06-14T23:59:59.999Z",
    expected: undefined,
  },
] as const;

describe("priceAt", () => {
  it.each(CASES)("$name", ({ prices, at, expected }) => {
    expect(priceAt([...prices], at)).toBe(expected);
  });
});
