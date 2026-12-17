import { describe, expect, it } from "vitest";
import { creditBlock } from "../../../src/rules/creditBlock.ts";

const CASES = [
  { name: "credit off, limit set", creditEnabled: false, creditBalance: 0, creditLimit: 500, amount: 1, expected: "credit.not_enabled" },
  {
    name: "credit off, no limit: not_enabled wins over not_set",
    creditEnabled: false,
    creditBalance: 0,
    creditLimit: null,
    amount: 1,
    expected: "credit.not_enabled",
  },
  { name: "credit on, no limit", creditEnabled: true, creditBalance: 0, creditLimit: null, amount: 1, expected: "setting.not_set" },
  { name: "300 + 200 = 500 is not over 500", creditEnabled: true, creditBalance: 300, creditLimit: 500, amount: 200, expected: undefined },
  { name: "300 + 201 = 501 is over 500", creditEnabled: true, creditBalance: 300, creditLimit: 500, amount: 201, expected: "credit.over_limit" },
  { name: "limit 0, amount 0 is not over", creditEnabled: true, creditBalance: 0, creditLimit: 0, amount: 0, expected: undefined },
  { name: "limit 0, amount 1 is over", creditEnabled: true, creditBalance: 0, creditLimit: 0, amount: 1, expected: "credit.over_limit" },
  { name: "overpaid -100 + 600 = 500 is not over 500", creditEnabled: true, creditBalance: -100, creditLimit: 500, amount: 600, expected: undefined },
  { name: "overpaid -100 + 601 = 501 is over 500", creditEnabled: true, creditBalance: -100, creditLimit: 500, amount: 601, expected: "credit.over_limit" },
] as const;

describe("creditBlock", () => {
  it.each(CASES)("$name", ({ creditEnabled, creditBalance, creditLimit, amount, expected }) => {
    expect(creditBlock({ creditEnabled, creditBalance, creditLimit }, amount)).toBe(expected);
  });
});
