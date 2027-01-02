import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { saleRpc } from "../../src/rpc/sale.ts";

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("sales list", () => {
  it("names the wrong fields in the order of the old checks", () => {
    const query = { source: "x", paymentType: "x", to: "x", from: "x", q: "a".repeat(101), pageSize: 0, page: 0 };

    expect(toFields(saleRpc.list_sales.args, { query })).toEqual([
      "query.page",
      "query.pageSize",
      "query.q",
      "query.from",
      "query.to",
      "query.paymentType",
      "query.source",
    ]);
  });

  it("accepts a total amount above the integer limit", () => {
    const page = { items: [], total: 2, page: 1, pageSize: 25, totals: { amount: 4_000_000_000, count: 2 } };

    expect(toFields(saleRpc.list_sales.result, page)).toBeUndefined();
  });
});
