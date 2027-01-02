import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { reportRpc } from "../../src/rpc/report.ts";

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

const toTable = ({ cell = "x", align = "left", format = "text" }: { cell?: unknown; align?: string; format?: string }) => ({
  columns: [{ key: "a", label: "A", align, format }],
  rows: [{ a: cell }],
});

describe.each(["get_report", "report_csv"] as const)("the args of %s", (fn) => {
  const { args } = reportRpc[fn];

  it.each(["sales", "nope", "", null])("accepts the slug %j", (slug) => {
    expect(args.parse({ slug })).toEqual({ slug, query: {} });
  });

  it.each([
    { name: "a null query", query: null },
    { name: "an empty query", query: {} },
    { name: "empty dates", query: { from: "", to: "" } },
    { name: "null dates", query: { from: null, to: null } },
  ])("reads $name as no range", ({ query }) => {
    expect(args.parse({ slug: "sales", query })).toEqual({ slug: "sales", query: {} });
  });

  it("keeps the dates and drops other keys of the query", () => {
    const parsed = args.parse({ slug: "sales", query: { from: "2028-02-29", to: "2026-06-10", page: 2 } });

    expect(parsed).toStrictEqual({ slug: "sales", query: { from: "2028-02-29", to: "2026-06-10" } });
  });

  it.each(["x", 7, true, []])("refuses the query %j", (query) => {
    expect(toFields(args, { slug: "sales", query })).toEqual(["query"]);
  });

  it("checks both types before any date", () => {
    expect(toFields(args, { slug: "sales", query: { from: "bad", to: 5 } })).toEqual(["query.to"]);
  });

  it("checks from before to", () => {
    expect(toFields(args, { slug: "sales", query: { from: "bad", to: "bad" } })?.[0]).toBe("query.from");
  });

  it.each([{}, { slug: 1 }, { slug: "sales", other: 1 }])("refuses the call %j", (raw) => {
    expect(args.safeParse(raw).success).toBe(false);
  });
});

describe("the result of get_report", () => {
  const { result } = reportRpc.get_report;

  it.each(["x", null, 10.001, -5, 4_000_000_000])("accepts the cell %j", (cell) => {
    expect(toFields(result, toTable({ cell }))).toBeUndefined();
  });

  it("refuses a boolean cell", () => {
    expect(toFields(result, toTable({ cell: true }))).toEqual(["rows.0.a"]);
  });

  it("refuses an unknown align and format", () => {
    expect(toFields(result, toTable({ align: "center", format: "percent" }))).toEqual(["columns.0.align", "columns.0.format"]);
  });
});

describe("the result of report_csv", () => {
  const { result } = reportRpc.report_csv;

  it("is text", () => {
    expect(result.safeParse("A\r\n").success).toBe(true);
    expect(result.safeParse(null).success).toBe(false);
  });
});
