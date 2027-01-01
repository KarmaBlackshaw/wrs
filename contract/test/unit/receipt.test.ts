import { describe, expect, it } from "vitest";
import { receiptCreateSchema, receiptFilterSchema, receiptListQuerySchema, receiptUpdateSchema } from "../../src/receipt.ts";

const ID = "00000000-0000-4000-a000-000000000001";

const toCreateBody = (overrides: Record<string, unknown> = {}) => ({
  fileId: ID,
  merchant: "Store",
  date: "2027-01-01",
  total: 10_000,
  ...overrides,
});

const toFields = (result: { error?: { issues: { path: PropertyKey[] }[] } }) => result.error?.issues.map(({ path }) => path.join("."));

describe("receiptCreateSchema", () => {
  it.each([null, 0, 10_000])("accepts a tax of %s", (tax) => {
    expect(receiptCreateSchema.safeParse(toCreateBody({ tax })).success).toBe(true);
  });

  it.each([-1, 10_001])("refuses a tax of %i on tax", (tax) => {
    expect(toFields(receiptCreateSchema.safeParse(toCreateBody({ tax })))).toEqual(["tax"]);
  });

  it("refuses a date before the year 2000", () => {
    expect(receiptCreateSchema.safeParse(toCreateBody({ date: "2000-01-01" })).success).toBe(true);
    expect(toFields(receiptCreateSchema.safeParse(toCreateBody({ date: "1999-12-31" })))).toEqual(["date"]);
  });

  it("limits the merchant to 255 code points after trimming", () => {
    expect(receiptCreateSchema.safeParse(toCreateBody({ merchant: ` ${"😀".repeat(255)} ` })).success).toBe(true);
    expect(toFields(receiptCreateSchema.safeParse(toCreateBody({ merchant: "😀".repeat(256) })))).toEqual(["merchant"]);
  });

  it("limits the tags to 20", () => {
    expect(receiptCreateSchema.safeParse(toCreateBody({ tagIds: Array(20).fill(ID) })).success).toBe(true);
    expect(toFields(receiptCreateSchema.safeParse(toCreateBody({ tagIds: Array(21).fill(ID) })))).toEqual(["tagIds"]);
  });

  it("reports the faults in the order the fields are checked", () => {
    const body = { fileId: 1, businessId: 1, categoryId: 1, merchant: 1, date: 1, total: 0, tax: -1, note: 1, tagIds: 1 };

    expect(toFields(receiptCreateSchema.safeParse(body))).toEqual(Object.keys(body));
  });
});

describe("receiptUpdateSchema", () => {
  it.each(["businessId", "categoryId", "tax", "note", "tagIds"])("accepts null for %s", (field) => {
    expect(receiptUpdateSchema.safeParse({ [field]: null }).success).toBe(true);
  });

  it.each(["merchant", "date", "total"])("refuses null for %s", (field) => {
    expect(toFields(receiptUpdateSchema.safeParse({ [field]: null }))).toEqual([field]);
  });
});

describe.each([
  ["receiptFilterSchema", receiptFilterSchema],
  ["receiptListQuerySchema", receiptListQuerySchema],
])("%s", (_name, schema) => {
  it("names to when from is after to", () => {
    expect(schema.safeParse({ from: "2027-01-01", to: "2027-01-01" }).success).toBe(true);
    expect(toFields(schema.safeParse({ from: "2027-01-02", to: "2027-01-01" }))).toEqual(["to"]);
  });

  it("reports the faults in the order the filters are checked", () => {
    const query = { from: 1, to: 1, q: 1, scope: 1, businessId: 1, categoryId: 1, tagId: 1 };

    expect(toFields(schema.safeParse(query))).toEqual(Object.keys(query));
  });
});

describe("receiptListQuerySchema with a page", () => {
  it("reports a bad page and page size before the filters", () => {
    const query = { page: 0, pageSize: 0, from: 1, to: 1, q: 1, scope: 1, businessId: 1, categoryId: 1, tagId: 1 };

    expect(toFields(receiptListQuerySchema.safeParse(query))).toEqual(Object.keys(query));
  });
});
