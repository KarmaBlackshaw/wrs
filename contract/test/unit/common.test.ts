import { describe, expect, it } from "vitest";
import { isoDateSchema, isoDateTimeSchema, trimmedTextSchema } from "../../src/common.ts";

describe("trimmedTextSchema", () => {
  it("counts the limits in code points", () => {
    const schema = trimmedTextSchema({ min: 2, max: 3 });

    expect(schema.safeParse("😀").success).toBe(false);
    expect(schema.safeParse("😀😀").success).toBe(true);
    expect(schema.safeParse("😀😀😀").success).toBe(true);
    expect(schema.safeParse("😀😀😀😀").success).toBe(false);
  });
});

describe("isoDateSchema", () => {
  it("refuses year 0000, which the database has no date for", () => {
    expect(isoDateSchema.safeParse("0000-01-01").success).toBe(false);
    expect(isoDateSchema.safeParse("0001-01-01").success).toBe(true);
    expect(isoDateSchema.safeParse("2027-02-29").success).toBe(false);
  });
});

describe("isoDateTimeSchema", () => {
  it("refuses year 0000, which the database has no date for", () => {
    expect(isoDateTimeSchema.safeParse("0000-01-01T00:00:00Z").success).toBe(false);
    expect(isoDateTimeSchema.safeParse("0001-01-01T00:00:00Z").success).toBe(true);
  });
});
