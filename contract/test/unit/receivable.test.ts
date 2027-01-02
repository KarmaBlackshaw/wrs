import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { creditAdjustmentCreateSchema, receivablePaymentCreateSchema, statementQuerySchema } from "../../src/receivable.ts";
import { customerRpc } from "../../src/rpc/customer.ts";
import { receivableRpc } from "../../src/rpc/receivable.ts";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const OVER_INT = 2_147_483_648;
const SUM = 5_000_000_000;
const AT = "2026-06-15T04:00:00.000Z";

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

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

describe("record_receivable_payment", () => {
  const { args } = receivableRpc.record_receivable_payment;
  const payment = { customerId: CUSTOMER_ID, amount: 1, method: "cash" };

  it.each([
    { name: "a payment with its own id", body: { ...payment, id: CUSTOMER_ID }, fields: undefined },
    { name: "the highest amount", body: { ...payment, amount: OVER_INT - 1 }, fields: undefined },
    { name: "a null id", body: { ...payment, id: null }, fields: ["body.id"] },
    { name: "a null customer", body: { ...payment, customerId: null }, fields: ["body.customerId"] },
    { name: "an amount of 0", body: { ...payment, amount: 0 }, fields: ["body.amount"] },
    { name: "an amount of 1.5", body: { ...payment, amount: 1.5 }, fields: ["body.amount"] },
    { name: "an amount above its column", body: { ...payment, amount: OVER_INT }, fields: ["body.amount"] },
    { name: "an amount as text", body: { ...payment, amount: "1" }, fields: ["body.amount"] },
    { name: "an unknown method", body: { ...payment, method: "card" }, fields: ["body.method"] },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "a list as the body", body: [], fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { body })).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const body = { method: "card", amount: 0, customerId: "customer", id: "payment" };

    expect(toFields(args, { body })).toEqual(["body.id", "body.customerId", "body.amount", "body.method"]);
  });

  it("drops a trip id, also a bad one, and other extra keys", () => {
    expect(args.parse({ body: { ...payment, tripId: "trip", source: "drawer" } })).toEqual({ body: payment });
  });

  it("refuses an extra argument", () => {
    expect(toFields(args, { body: payment, extra: 1 })).toEqual([""]);
  });
});

describe("create_credit_adjustment", () => {
  const { args } = receivableRpc.create_credit_adjustment;
  const adjustment = { customerId: CUSTOMER_ID, amount: 1, reason: "Count" };

  it.each([
    { name: "the highest raise", body: { ...adjustment, amount: OVER_INT - 1 }, fields: undefined },
    { name: "the highest lowering", body: { ...adjustment, amount: 1 - OVER_INT }, fields: undefined },
    { name: "a reason of 255 characters", body: { ...adjustment, reason: "a".repeat(255) }, fields: undefined },
    { name: "a reason of 255 characters between spaces", body: { ...adjustment, reason: `  ${"a".repeat(255)}  ` }, fields: undefined },
    { name: "a reason of 255 emoji", body: { ...adjustment, reason: "\u{1F4A7}".repeat(255) }, fields: undefined },
    { name: "a reason of 256 characters", body: { ...adjustment, reason: "a".repeat(256) }, fields: ["body.reason"] },
    { name: "a reason of 256 emoji", body: { ...adjustment, reason: "\u{1F4A7}".repeat(256) }, fields: ["body.reason"] },
    { name: "a reason of only spaces", body: { ...adjustment, reason: "   " }, fields: ["body.reason"] },
    { name: "an empty reason", body: { ...adjustment, reason: "" }, fields: ["body.reason"] },
    { name: "a null reason", body: { ...adjustment, reason: null }, fields: ["body.reason"] },
    { name: "no reason", body: { customerId: CUSTOMER_ID, amount: 1 }, fields: ["body.reason"] },
    { name: "an amount of 0", body: { ...adjustment, amount: 0 }, fields: ["body.amount"] },
    { name: "an amount of 1.5", body: { ...adjustment, amount: 1.5 }, fields: ["body.amount"] },
    { name: "a raise above its column", body: { ...adjustment, amount: OVER_INT }, fields: ["body.amount"] },
    { name: "a lowering below the limit", body: { ...adjustment, amount: -OVER_INT }, fields: ["body.amount"] },
    { name: "an amount as text", body: { ...adjustment, amount: "1" }, fields: ["body.amount"] },
    { name: "a null amount", body: { ...adjustment, amount: null }, fields: ["body.amount"] },
    { name: "a null id", body: { ...adjustment, id: null }, fields: ["body.id"] },
    { name: "a null customer", body: { ...adjustment, customerId: null }, fields: ["body.customerId"] },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "a list as the body", body: [], fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { body })).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const body = { reason: "", amount: 0, customerId: "customer", id: "adjustment" };

    expect(toFields(args, { body })).toEqual(["body.id", "body.customerId", "body.amount", "body.reason"]);
  });

  it("trims the reason and drops extra keys", () => {
    const body = { ...adjustment, reason: "  Count  ", createdBy: CUSTOMER_ID, reference: "R-1" };

    expect(args.parse({ body })).toEqual({ body: adjustment });
  });

  it("refuses an extra argument", () => {
    expect(toFields(args, { body: adjustment, extra: 1 })).toEqual([""]);
  });
});

describe("list_receivables", () => {
  const { args } = receivableRpc.list_receivables;

  it.each([
    { name: "no query", raw: {}, fields: undefined },
    { name: "the oldest bucket", raw: { query: { aging: "30+" } }, fields: undefined },
    { name: "an unknown bucket", raw: { query: { aging: "8" } }, fields: ["query.aging"] },
    { name: "a page of 0", raw: { query: { page: 0 } }, fields: ["query.page"] },
    { name: "a page size of 101", raw: { query: { pageSize: 101 } }, fields: ["query.pageSize"] },
    { name: "a search of 101 characters", raw: { query: { q: "a".repeat(101) } }, fields: ["query.q"] },
    { name: "an extra argument", raw: { query: {}, extra: 1 }, fields: [""] },
  ])("$name", ({ raw, fields }) => {
    expect(toFields(args, raw)).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const query = { aging: "8", q: "a".repeat(101), pageSize: 0, page: 0 };

    expect(toFields(args, { query })).toEqual(["query.page", "query.pageSize", "query.q", "query.aging"]);
  });
});

describe("get_customer_ledger", () => {
  const { args } = receivableRpc.get_customer_ledger;

  it.each([
    { name: "a null id", raw: { id: null }, fields: undefined },
    { name: "an extra argument", raw: { id: CUSTOMER_ID, extra: 1 }, fields: [""] },
    { name: "a search text, which the ledger ignores", raw: { id: CUSTOMER_ID, query: { q: "a".repeat(101) } }, fields: undefined },
    { name: "a page", raw: { id: CUSTOMER_ID, query: { page: "2", pageSize: "10" } }, fields: undefined },
    { name: "an id that is not a uuid", raw: { id: "customer" }, fields: ["id"] },
    { name: "a page of 0", raw: { id: CUSTOMER_ID, query: { page: 0 } }, fields: ["query.page"] },
    { name: "a page size of 101", raw: { id: CUSTOMER_ID, query: { pageSize: 101 } }, fields: ["query.pageSize"] },
  ])("$name", ({ raw, fields }) => {
    expect(toFields(args, raw)).toEqual(fields);
  });
});

describe("get_customer_statement", () => {
  const { args } = receivableRpc.get_customer_statement;

  it.each([
    { name: "a period of one day", query: { from: "2026-01-01", to: "2026-01-01" }, field: undefined },
    { name: "a period of 366 days", query: { from: "2026-01-01", to: "2027-01-02" }, field: undefined },
    { name: "a period of 367 days", query: { from: "2026-01-01", to: "2027-01-03" }, field: "query.to" },
    { name: "an end before the start", query: { from: "2026-01-02", to: "2026-01-01" }, field: "query.to" },
    { name: "a start that is no day", query: { from: "2026-02-30", to: "2026-03-01" }, field: "query.from" },
    { name: "an end that is no day", query: { from: "2026-03-01", to: "march" }, field: "query.to" },
    { name: "two bad days, the start first", query: { to: "march", from: "april" }, field: "query.from" },
    { name: "an empty query", query: {}, field: "query.from" },
    { name: "a null query", query: null, field: "query.from" },
    { name: "no query", query: undefined, field: "query.from" },
    { name: "empty days", query: { from: "", to: "" }, field: "query.from" },
  ])("$name", ({ query, field }) => {
    const first = toFields(args, { id: CUSTOMER_ID, query })?.[0];

    expect(first).toBe(field);
  });

  it("refuses an extra argument", () => {
    expect(toFields(args, { id: CUSTOMER_ID, query: { from: "2026-01-01", to: "2026-01-01" }, extra: 1 })).toEqual([""]);
  });

  it("takes a null id, which the handler does not find", () => {
    expect(toFields(args, { id: null, query: { from: "2026-01-01", to: "2026-01-01" } })).toBeUndefined();
  });
});

describe("sums above the limit of a column", () => {
  const buckets = { current: SUM, "7": SUM, "15": SUM, "30+": SUM };

  const receivable = {
    customerId: CUSTOMER_ID,
    name: "Ana Cruz",
    phone: "0917",
    creditBalance: SUM,
    creditLimit: null,
    agingBucket: "current",
    oldestUnpaidOn: "2026-06-15",
    lastPaymentAt: null,
    buckets,
  };

  const statementEntry = {
    id: CUSTOMER_ID,
    refType: "adjustment",
    kind: "adjustment",
    occurredAt: AT,
    description: "Adjustment: Count",
    charge: 1,
    credit: 0,
    balance: SUM,
  };
  const page = { total: 1, page: 1, pageSize: 25 };

  const customer = {
    id: CUSTOMER_ID,
    firstName: "Ana",
    lastName: "Cruz",
    phone: "0917",
    address: "Purok 1",
    status: "active",
    riderId: null,
    riderName: null,
    deliveryIntervalDays: null,
    creditEnabled: false,
    creditLimitOverride: null,
    creditLimit: null,
    depositWaived: false,
    heldByType: { round: 0, slim: 0 },
    containersHeld: 0,
    depositOnFile: SUM,
    creditBalance: SUM,
    agingBucket: null,
    lastDeliveredAt: null,
    nextDueOn: null,
    dueStatus: "not_due",
    coverage: null,
    createdAt: AT,
    updatedAt: AT,
  };

  it("takes a customer with a container type of his own in the credit aging", () => {
    const withOwnType = { ...customer, heldByType: { round: 0, slim: 0, jumbo: 1 } };
    const value = { buckets: [{ bucket: "current", total: 1, customers: [withOwnType] }], grandTotal: 1 };

    expect(customerRpc.get_credit_aging.result.safeParse(value).success).toBe(true);
  });

  it.each([
    {
      name: "the list of receivables",
      schema: receivableRpc.list_receivables.result,
      value: { ...page, items: [receivable], totals: { balance: SUM, customers: 1, buckets } },
    },
    {
      name: "the ledger",
      schema: receivableRpc.get_customer_ledger.result,
      value: { ...page, items: [{ ...statementEntry, openAmount: 1 }], summary: receivable },
    },
    {
      name: "the statement",
      schema: receivableRpc.get_customer_statement.result,
      value: {
        customer: { customerId: CUSTOMER_ID, name: "Ana Cruz", phone: "0917", creditLimit: null },
        from: "2026-06-01",
        to: "2026-06-30",
        openingBalance: -SUM,
        totalCharges: SUM,
        totalCredits: SUM,
        closingBalance: -SUM,
        entries: [statementEntry],
        aging: [{ bucket: "current", total: SUM }],
        generatedAt: AT,
      },
    },
    { name: "a customer", schema: customerRpc.get_customer.result, value: customer },
    {
      name: "the credit aging",
      schema: customerRpc.get_credit_aging.result,
      value: { buckets: [{ bucket: "current", total: SUM, customers: [customer] }], grandTotal: SUM },
    },
  ])("$name takes them", ({ schema, value }) => {
    expect(schema.parse(value)).toEqual(value);
  });
});
