import { describe, expect, it } from "vitest";
import { customerCreateSchema } from "../../../src/customer.ts";
import { DELIVERY_INTERVAL_DAYS } from "../../../src/rules/customerLimits.ts";

const CASES = [
  { name: "0 is below the minimum", deliveryIntervalDays: 0, isValid: false },
  { name: "1 is the minimum", deliveryIntervalDays: 1, isValid: true },
  { name: "7 is typical", deliveryIntervalDays: 7, isValid: true },
  { name: "365 is the maximum", deliveryIntervalDays: 365, isValid: true },
  { name: "366 is above the maximum", deliveryIntervalDays: 366, isValid: false },
  { name: "1.5 is not an integer", deliveryIntervalDays: 1.5, isValid: false },
] as const;

describe("customerLimits", () => {
  it("pins the delivery interval bounds", () => {
    expect(DELIVERY_INTERVAL_DAYS).toEqual({ min: 1, max: 365 });
  });

  it.each(CASES)("$name", ({ deliveryIntervalDays, isValid }) => {
    const { success } = customerCreateSchema.shape.deliveryIntervalDays.safeParse(deliveryIntervalDays);

    expect(success).toBe(isValid);
  });
});
