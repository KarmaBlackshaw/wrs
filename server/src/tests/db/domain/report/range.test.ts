import { rpcContract } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { insertExpense } from "../../support/insertExpense.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { toReportId } from "../../support/toReportId.ts";

const NOW = "2026-06-15T15:59:59.999Z";
const NEXT_DAY = "2026-06-15T16:00:00.000Z";

const EXPENSES = [
  { date: "2026-05-16", amount: 1 },
  { date: "2026-05-17", amount: 2 },
  { date: "2026-06-15", amount: 3 },
  { date: "2026-06-16", amount: 4 },
];

const DEFAULT_QUERIES = [
  { title: "no query", query: undefined },
  { title: "a null query", query: null },
  { title: "an empty query", query: {} },
  { title: "empty dates", query: { from: "", to: "" } },
  { title: "null dates", query: { from: null, to: null } },
];

const RANGES = [
  { query: { from: "2026-06-15" }, amounts: [3] },
  { query: { from: "2026-05-16" }, amounts: [3, 2, 1] },
  { query: { to: "2026-06-15" }, amounts: [3, 2] },
  { query: { to: "2026-05-16" }, amounts: [1] },
  { query: { from: "2030-01-01", to: "2030-01-02" }, amounts: [] },
  { query: { from: "2030-01-01" }, amounts: [] },
  { query: { from: "2026-06-16", to: "2026-05-16" }, amounts: [] },
  { query: { from: "2026-06-15", page: 2, other: "x" }, amounts: [3] },
  { query: { from: "2026-01-01", to: "2026-04-02" }, amounts: [] },
  { query: { from: "2028-02-29", to: "2028-02-29" }, amounts: [] },
  { query: { to: "0001-01-30" }, amounts: [] },
];

const INVALID_DATES: unknown[] = [
  "2026-02-30",
  "2026-02-29",
  "2026-13-01",
  "10/03/2026",
  "2026-3-1",
  "20260310",
  "2026-03-10 ",
  " ",
  "2026-03-10T00:00:00Z",
  "0000-01-01",
  "today",
  20_260_310,
  true,
  ["2026-03-10"],
  {},
];

const ORDERED_ERRORS = [
  { query: { from: "bad", to: 5 }, field: "to" },
  { query: { from: 5, to: 5 }, field: "from" },
  { query: { from: "bad", to: "bad" }, field: "from" },
  { query: { from: "2026-02-30" }, field: "from" },
  { query: { to: "0001-01-10" }, field: "from" },
];

const NON_OBJECTS: unknown[] = ["x", 7, true, [], [{ from: "2026-06-15" }]];

const UNKNOWN_SLUGS = ["nope", "Sales", "sales ", "", null, "constructor", "toString", "__proto__"];

const toInvalid = (field: string) => ({ statusCode: 400, body: { code: "validation", message: "Some fields are invalid.", details: { field } } });

const TOO_LONG = { statusCode: 400, body: { code: "validation", message: "The date range can't be longer than 92 days.", details: { field: "from" } } };

let reports: TReports;

const readAmounts = async ({ query, now = NOW }: { query?: unknown; now?: string }) => {
  const result = await reports.read({ slug: "expenses", query, now });
  const { rows } = rpcContract.get_report.result.parse(result);

  return rows.map(({ amount }) => amount);
};

beforeAll(async () => {
  reports = await openReports();
  const { db, ids } = reports;

  for (const [index, { date, amount }] of EXPENSES.entries()) {
    await insertExpense({ db, id: toReportId(501 + index), categoryId: ids.category, paidBy: ids.cora, amount, date });
  }
});

afterAll(async () => {
  await reports.db.destroy();
});

describe.each(DEFAULT_QUERIES)("$title", ({ query }) => {
  test("covers the 30 days that end today in Manila", async () => {
    const today = await readAmounts({ query });
    const tomorrow = await readAmounts({ query, now: NEXT_DAY });

    expect(today).toEqual([3, 2]);
    expect(tomorrow).toEqual([4, 3]);
  });
});

test.each(RANGES)("reads the range $query", async ({ query, amounts }) => {
  const read = await readAmounts({ query });

  expect(read).toEqual(amounts);
});

test("monthly-profit has no month when from is after to", async () => {
  const report = await reports.read({ slug: "monthly-profit", query: { from: "2026-06-16", to: "2026-05-16" }, now: NOW });

  expect(report).toMatchObject({ rows: [] });
});

describe.each(["read", "readCsv"] as const)("the errors of %s", (reader) => {
  const ask = ({ slug = "expenses", query }: { slug?: string | null; query?: unknown }) => reports[reader]({ slug, query, now: NOW });

  test.each([{ from: "2026-01-01", to: "2026-04-03" }, { from: "2026-01-01" }])("refuses more than 92 days, %j", async (query) => {
    await expect(ask({ query })).rejects.toMatchObject(TOO_LONG);
  });

  describe.each(["from", "to"])("a bad %s", (field) => {
    test.each(INVALID_DATES)("refuses %j", async (value) => {
      await expect(ask({ query: { [field]: value } })).rejects.toMatchObject(toInvalid(field));
    });
  });

  test.each(ORDERED_ERRORS)("names $field for $query", async ({ query, field }) => {
    await expect(ask({ query })).rejects.toMatchObject(toInvalid(field));
  });

  test.each(NON_OBJECTS)("refuses the query %j", async (query) => {
    await expect(ask({ query })).rejects.toMatchObject(toInvalid("query"));
  });

  test.each(UNKNOWN_SLUGS)("does not find the report %j, whatever the query", async (slug) => {
    const notFound = { statusCode: 404, body: { code: "not_found", message: "Report not found.", details: { slug } } };

    await expect(ask({ slug })).rejects.toMatchObject(notFound);
    await expect(ask({ slug, query: "x" })).rejects.toMatchObject(notFound);
  });
});
