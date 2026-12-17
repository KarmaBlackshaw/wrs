import { describe, expect, it } from "vitest";
import { moneySchema } from "../../../src/common.ts";
import { MONEY_MAX, MONEY_MIN } from "../../../src/rules/moneyLimits.ts";

const CASES = [
  { name: "max", value: 2147483647, isValid: true },
  { name: "max + 1", value: 2147483648, isValid: false },
  { name: "min", value: -2147483648, isValid: true },
  { name: "min - 1", value: -2147483649, isValid: false },
  { name: "0", value: 0, isValid: true },
  { name: "1.5 is not an integer", value: 1.5, isValid: false },
] as const;

describe("moneyLimits", () => {
  it("pins the 32-bit integer bounds", () => {
    expect(MONEY_MAX).toBe(2_147_483_647);
    expect(MONEY_MIN).toBe(-2_147_483_648);
  });

  it.each(CASES)("$name", ({ value, isValid }) => {
    const { success } = moneySchema.safeParse(value);

    expect(success).toBe(isValid);
  });
});
