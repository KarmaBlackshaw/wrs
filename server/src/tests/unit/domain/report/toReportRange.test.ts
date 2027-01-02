import { rpcContract } from "@wrs/contract/rpc/index";
import { describe, expect, test } from "vitest";
import { toReportRange } from "../../../../domain/report/toReportRange.ts";
import { parseArgs } from "../../../../lib/validation/parseArgs.ts";

const NOW = new Date("2026-06-15T04:00:00.000Z");

const toInvalid = (field: string) => ({ statusCode: 400, body: { code: "validation", message: "Some fields are invalid.", details: { field } } });

const TOO_LONG = { statusCode: 400, body: { code: "validation", message: "The date range can't be longer than 92 days.", details: { field: "from" } } };

describe("the defaults", () => {
  test.each([
    { at: "2026-06-15T15:59:59.999Z", from: "2026-05-17", to: "2026-06-15" },
    { at: "2026-06-15T16:00:00.000Z", from: "2026-05-18", to: "2026-06-16" },
  ])("end on the Manila day of $at", ({ at, from, to }) => {
    expect(toReportRange({}, new Date(at))).toMatchObject({ from, to });
  });

  test.each([
    { to: "2026-06-01", from: "2026-05-03" },
    { to: "2026-01-15", from: "2025-12-17" },
    { to: "2027-03-01", from: "2027-01-31" },
    { to: "2028-03-01", from: "2028-02-01" },
    { to: "0001-01-30", from: "0001-01-01" },
  ])("start 29 days before $to", ({ to, from }) => {
    expect(toReportRange({ to }, NOW)).toMatchObject({ from, to });
  });

  test("keep a given from and end today", () => {
    expect(toReportRange({ from: "2026-06-01" }, NOW)).toMatchObject({ from: "2026-06-01", to: "2026-06-15" });
  });

  test("refuse a start before year 1", () => {
    expect(() => toReportRange({ to: "0001-01-10" }, NOW)).toThrowError(expect.objectContaining(toInvalid("from")));
  });
});

describe("the span", () => {
  test("passes with 92 days", () => {
    const range = toReportRange({ from: "2026-01-01", to: "2026-04-02" }, NOW);

    expect(range).toMatchObject({ from: "2026-01-01", to: "2026-04-02", lastMoment: new Date("2026-04-02T15:59:59.999Z") });
  });

  test.each([{ from: "2026-01-01", to: "2026-04-03" }, { from: "2026-01-01" }])("fails above 92 days, %j", (query) => {
    expect(() => toReportRange(query, NOW)).toThrowError(expect.objectContaining(TOO_LONG));
  });

  test("passes when from is after to", () => {
    expect(toReportRange({ from: "2026-06-16", to: "2026-05-16" }, NOW)).toMatchObject({ from: "2026-06-16", to: "2026-05-16" });
  });
});

describe("the order of the query errors", () => {
  test.each([
    { query: "x", field: "query" },
    { query: 7, field: "query" },
    { query: true, field: "query" },
    { query: [], field: "query" },
    { query: [{ from: "2026-06-10" }], field: "query" },
    { query: { from: 1 }, field: "from" },
    { query: { to: {} }, field: "to" },
    { query: { from: 5, to: 5 }, field: "from" },
    { query: { from: "bad", to: 5 }, field: "to" },
    { query: { from: "bad", to: "bad" }, field: "from" },
    { query: { from: "2026-06-10", to: "bad" }, field: "to" },
    { query: { from: "2026-02-30" }, field: "from" },
  ])("names $field for $query", ({ query, field }) => {
    const read = () => parseArgs(rpcContract.get_report.args, { slug: "sales", query });

    expect(read).toThrowError(expect.objectContaining(toInvalid(field)));
  });
});
