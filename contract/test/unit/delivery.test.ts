import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { deliveryRpc } from "../../src/rpc/delivery.ts";
import { deliverySchema } from "../../src/trip.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const OVER_INT = 2_147_483_648;

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("list_deliveries", () => {
  const { args } = deliveryRpc.list_deliveries;

  it.each([
    { name: "no query", query: null, fields: undefined },
    { name: "empty filters", query: { q: "", customerId: "", tripId: "" }, fields: undefined },
    { name: "every filter", query: { page: 1, pageSize: 100, q: "a", customerId: ID, tripId: ID }, fields: undefined },
    { name: "a page of 0", query: { page: 0 }, fields: ["query.page"] },
    { name: "a page size of 101", query: { pageSize: 101 }, fields: ["query.pageSize"] },
    { name: "a q of 101 characters", query: { q: "a".repeat(101) }, fields: ["query.q"] },
    { name: "a customer that is not a uuid", query: { customerId: "customer" }, fields: ["query.customerId"] },
    { name: "a trip that is not a uuid", query: { tripId: "trip" }, fields: ["query.tripId"] },
  ])("$name", ({ query, fields }) => {
    expect(toFields(args, { query })).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const query = { tripId: "trip", customerId: "customer", q: "a".repeat(101), pageSize: 0, page: 0 };

    expect(toFields(args, { query })).toEqual(["query.page", "query.pageSize", "query.q", "query.customerId", "query.tripId"]);
  });
});

describe("the deposit of a delivery", () => {
  it("allows a sum above the money column", () => {
    expect(deliverySchema.shape.depositCollected.safeParse(OVER_INT).success).toBe(true);
  });
});
