import { describe, expect, it } from "vitest";
import { customerPriceRemoveSchema, customerPriceSetSchema, priceTierRemoveSchema, priceTierSetSchema } from "../../src/pricing.ts";

const PRODUCT_ID = "2f1c7c9e-6a1b-4b53-9a57-1d3f0f6f7a10";

const timeOfLength = (length: number) => `2027-01-04T00:00:00.${"1".repeat(length - "2027-01-04T00:00:00.Z".length)}Z`;

const WRITES = [
  { name: "priceTierSetSchema", schema: priceTierSetSchema, body: { minQty: 2, amount: 1 } },
  { name: "priceTierRemoveSchema", schema: priceTierRemoveSchema, body: { minQty: 2 } },
  { name: "customerPriceSetSchema", schema: customerPriceSetSchema, body: { productId: PRODUCT_ID, amount: 1 } },
  { name: "customerPriceRemoveSchema", schema: customerPriceRemoveSchema, body: { productId: PRODUCT_ID } },
];

describe.each(WRITES)("$name", ({ schema, body }) => {
  it("refuses a time that is too long for the database to read", () => {
    expect(schema.safeParse({ ...body, effectiveFrom: timeOfLength(149) }).success).toBe(true);
    expect(schema.safeParse({ ...body, effectiveFrom: timeOfLength(150) }).success).toBe(false);
  });

  it("refuses a null time", () => {
    expect(schema.safeParse({ ...body, effectiveFrom: null }).success).toBe(false);
  });
});

describe("an everyone tier from 1", () => {
  it.each([{ body: { minQty: 1, amount: 1 } }, { body: { customerType: null, minQty: 1, amount: 1 } }])("cannot be set: $body", ({ body }) => {
    const parsed = priceTierSetSchema.safeParse(body);

    expect(parsed.error?.issues.map(({ path }) => path)).toEqual([["minQty"]]);
  });

  it("can be named in a removal", () => {
    expect(priceTierRemoveSchema.safeParse({ minQty: 1 }).success).toBe(true);
  });
});
