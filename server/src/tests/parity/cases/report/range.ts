import type { TJson, TWrittenCase } from "../../types.ts";
import { WASHER_ID } from "../support/employeeIds.ts";
import { toExpenseCategoryStatement } from "../support/toExpenseCategoryStatement.ts";
import { toExpenseStatement } from "../support/toExpenseStatement.ts";
import { toHolderStatements } from "../support/toHolderStatements.ts";
import { toReportCase } from "../support/toReportCase.ts";

const NOW = "2026-06-15T15:59:59.999Z";
const NEXT_DAY = "2026-06-15T16:00:00.000Z";
const AS_HOLDER = { actorId: WASHER_ID, workspace: "owner" };

const EXPENSES = [
  { date: "2026-05-16", amount: 1 },
  { date: "2026-05-17", amount: 2 },
  { date: "2026-06-15", amount: 3 },
  { date: "2026-06-16", amount: 4 },
];

const SETUP = [
  toExpenseCategoryStatement({ n: 1, name: "Range" }),
  ...EXPENSES.map(({ date, amount }, index) => toExpenseStatement({ n: index + 1, date, amount })),
];

const DEFAULT_QUERIES: { name: string; query?: TJson }[] = [
  { name: "no query" },
  { name: "a null query", query: null },
  { name: "an empty query", query: {} },
  { name: "empty dates", query: { from: "", to: "" } },
  { name: "null dates", query: { from: null, to: null } },
];

const QUERIES: TJson[] = [
  { from: "2026-06-15" },
  { from: "2026-05-16" },
  { to: "2026-06-15" },
  { to: "2026-05-16" },
  { from: "2030-01-01", to: "2030-01-02" },
  { from: "2030-01-01" },
  { from: "2026-06-16", to: "2026-05-16" },
  { from: "2026-01-01", to: "2026-04-02" },
  { from: "2026-01-01", to: "2026-04-03" },
  { from: "2026-01-01" },
  { from: "2028-02-29", to: "2028-02-29" },
  { to: "0001-01-30" },
  { to: "0001-01-10" },
  { from: "bad", to: 5 },
  { from: 5, to: 5 },
  { from: "bad", to: "bad" },
  { from: "2026-02-30" },
  "x",
  7,
  true,
  [],
  [{ from: "2026-06-15" }],
];

const INVALID_DATES: TJson[] = [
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

const UNKNOWN_SLUGS = ["nope", "Sales", "sales ", "", null, "constructor", "toString", "__proto__"];

const toRangeCase = ({ name, query, now = NOW }: { name: string; query?: TJson; now?: string }) =>
  toReportCase({ name, slug: "expenses", query, setup: SETUP, now });

export const rangeCases: readonly TWrittenCase[] = [
  ...DEFAULT_QUERIES.flatMap(({ name, query }) => [
    toRangeCase({ name: `${name} at the end of the Manila day`, query }),
    toRangeCase({ name: `${name} at the next Manila day`, query, now: NEXT_DAY }),
  ]),
  ...QUERIES.map((query) => toRangeCase({ name: `the query ${JSON.stringify(query)}`, query })),
  ...INVALID_DATES.flatMap((value) => [
    toRangeCase({ name: `from ${JSON.stringify(value)}`, query: { from: value, to: "2026-06-15" } }),
    toRangeCase({ name: `to ${JSON.stringify(value)}`, query: { from: "2026-06-01", to: value } }),
  ]),
  ...UNKNOWN_SLUGS.flatMap((slug) => [
    toReportCase({ name: "unknown", slug, setup: SETUP }),
    toReportCase({ name: "unknown with a text query", slug, query: "x", setup: SETUP }),
  ]),
  ...["reports.view", "sales.view"].map((code) =>
    toReportCase({ name: `only ${code}`, slug: "expenses", setup: [...SETUP, ...toHolderStatements([code])], actor: AS_HOLDER })
  ),
];
