import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { depositRpc } from "../../src/rpc/deposit.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const AT = "2026-01-01T00:00:00.000Z";

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("deposit list", () => {
  it("names the wrong fields in the order of the old checks", () => {
    const query = { customerId: "x", q: "a".repeat(101), pageSize: 0, page: 0 };

    expect(toFields(depositRpc.list_deposits.args, { query })).toEqual(["query.page", "query.pageSize", "query.q", "query.customerId"]);
  });

  it("accepts a stored container code that is neither round nor slim", () => {
    const deposit = {
      id: ID,
      customerId: ID,
      customerName: "Ana Cruz",
      containerType: "jug",
      qty: 1,
      amount: 100,
      kind: "collected",
      method: null,
      tripId: null,
      drawerSessionId: null,
      refType: null,
      refId: null,
      createdBy: ID,
      byName: "Asa King",
      createdAt: AT,
      updatedAt: AT,
    };

    expect(toFields(depositRpc.list_deposits.result, { items: [deposit], total: 1, page: 1, pageSize: 25 })).toBeUndefined();
  });
});
