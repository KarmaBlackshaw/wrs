import { describe, expect, it } from "vitest";
import { z } from "zod";
import { pageQuerySchema } from "../../../src/common.ts";
import { lookupIdSchema, noArgsSchema, queryArgs } from "../../../src/rpc/args.ts";

const args = queryArgs(pageQuerySchema.extend({ kind: z.enum(["a", "b"]).optional() }));

const toFields = (raw: unknown) => args.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("queryArgs", () => {
  it("reads a missing, null or non-object query as no filters", () => {
    for (const raw of [{}, { query: null }, { query: "text" }, { query: ["page"] }, { query: 5 }, { query: true }]) {
      expect(args.parse(raw)).toEqual({ query: {} });
    }
  });

  it("leaves out empty and null fields", () => {
    expect(args.parse({ query: { page: "", pageSize: null, q: "", kind: null } })).toEqual({ query: {} });
  });

  it("reads other values as text", () => {
    expect(args.parse({ query: { page: "2", pageSize: 100, q: 5 } })).toEqual({ query: { page: 2, pageSize: 100, q: "5" } });
    expect(toFields({ query: { page: true } })).toEqual(["query.page"]);
  });

  it("limits page, pageSize and q", () => {
    expect(args.parse({ query: { page: 2_147_483_647 } })).toEqual({ query: { page: 2_147_483_647 } });
    expect(toFields({ query: { page: 2_147_483_648 } })).toEqual(["query.page"]);
    expect(toFields({ query: { page: 1.5 } })).toEqual(["query.page"]);
    expect(toFields({ query: { page: 0 } })).toEqual(["query.page"]);
    expect(toFields({ query: { pageSize: 101 } })).toEqual(["query.pageSize"]);
    expect(args.safeParse({ query: { q: ` ${"a".repeat(100)} ` } }).success).toBe(true);
    expect(toFields({ query: { q: "a".repeat(101) } })).toEqual(["query.q"]);
  });

  it("refuses other arguments", () => {
    expect(args.safeParse({ extra: 1 }).success).toBe(false);
  });
});

describe("lookupIdSchema and noArgsSchema", () => {
  it("accept a null id and no arguments only", () => {
    expect(lookupIdSchema.safeParse(null).success).toBe(true);
    expect(lookupIdSchema.safeParse("nope").success).toBe(false);
    expect(lookupIdSchema.safeParse(undefined).success).toBe(false);
    expect(noArgsSchema.safeParse({}).success).toBe(true);
    expect(noArgsSchema.safeParse({ id: null }).success).toBe(false);
  });
});
