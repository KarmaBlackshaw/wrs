import { describe, expect, it } from "vitest";
import { storedContainerTypeSchema } from "../../src/container.ts";
import { priceCreateSchema, productCreateSchema, storedProductSchema } from "../../src/product.ts";
import { containerTypeRpc } from "../../src/rpc/containerType.ts";

const timeOfLength = (length: number) => `2027-01-04T00:00:00.${"1".repeat(length - "2027-01-04T00:00:00.Z".length)}Z`;

describe("priceCreateSchema", () => {
  it("refuses a time that is too long for the database to read", () => {
    expect(priceCreateSchema.safeParse({ amount: 1, effectiveFrom: timeOfLength(149) }).success).toBe(true);
    expect(priceCreateSchema.safeParse({ amount: 1, effectiveFrom: timeOfLength(150) }).success).toBe(false);
  });
});

describe("stored container type codes", () => {
  it("answers any stored code but takes only the known ones", () => {
    const product = {
      id: "2f1c7c9e-6a1b-4b53-9a57-1d3f0f6f7a10",
      name: "Synced",
      kind: "refill",
      containerType: "synct",
      parentId: null,
      variationLabel: null,
      active: true,
      currentPrice: null,
      upcomingPrices: [],
      createdAt: "2027-01-04T00:00:00.000Z",
      updatedAt: "2027-01-04T00:00:00.000Z",
    };

    expect(storedProductSchema.safeParse(product).success).toBe(true);
    expect(storedContainerTypeSchema.safeParse({ code: "synct", deliverable: true, depositAmount: 100 }).success).toBe(true);
    expect(productCreateSchema.safeParse({ name: "Synced", kind: "refill", containerType: "synct", price: 1 }).success).toBe(false);
    expect(containerTypeRpc.update_container_type.args.safeParse({ code: "synct", body: { depositAmount: 1 } }).success).toBe(false);
  });
});
