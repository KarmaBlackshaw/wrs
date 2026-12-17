import { describe, expect, it } from "vitest";
import { creditAdjustmentCreateSchema, receivablePaymentCreateSchema, statementQuerySchema } from "../../src/receivable.ts";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";

const ADJUSTMENT_CASES = [
  { name: "positive amount", amount: 500, reason: "Missed charge", isValid: true },
  { name: "negative amount", amount: -500, reason: "Write-off", isValid: true },
  { name: "zero amount", amount: 0, reason: "Nothing", isValid: false },
  { name: "blank reason", amount: 500, reason: "   ", isValid: false },
  { name: "fractional amount", amount: 1.5, reason: "Bad", isValid: false },
] as const;

describe("creditAdjustmentCreateSchema", () => {
  it.each(ADJUSTMENT_CASES)("$name", ({ amount, reason, isValid }) => {
    const result = creditAdjustmentCreateSchema.safeParse({ customerId: CUSTOMER_ID, amount, reason });

    expect(result.success).toBe(isValid);
  });
});

describe("receivablePaymentCreateSchema", () => {
  it("rejects a zero amount", () => {
    const result = receivablePaymentCreateSchema.safeParse({ customerId: CUSTOMER_ID, amount: 0, method: "cash" });

    expect(result.success).toBe(false);
  });

  it("accepts a positive amount", () => {
    const result = receivablePaymentCreateSchema.safeParse({ customerId: CUSTOMER_ID, amount: 1000, method: "e_wallet" });

    expect(result.success).toBe(true);
  });
});

describe("statementQuerySchema", () => {
  it("requires both dates", () => {
    expect(statementQuerySchema.safeParse({ from: "2026-01-01" }).success).toBe(false);
    expect(statementQuerySchema.safeParse({ from: "2026-01-01", to: "2026-01-31" }).success).toBe(true);
  });
});
