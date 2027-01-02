import { afterAll, beforeAll, expect, test } from "vitest";
import { insertProfitRows } from "../../support/insertProfitRows.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";

const COLUMNS = toExpectedColumns([
  ["month", "Month", "text"],
  ["sales", "Sales", "money"],
  ["expenses", "Expenses", "money"],
  ["profit", "Profit", "money"],
]);

let desk: TReports;

beforeAll(async () => {
  desk = await openReports();
  await insertProfitRows(desk);
});

afterAll(async () => {
  await desk.db.destroy();
});

test("sums sales and expenses of each month, cut to the range, also for a month without rows", async () => {
  const report = await desk.read({ slug: "monthly-profit", query: { from: "2026-03-15", to: "2026-06-10" } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { month: "2026-03", sales: 303, expenses: 33, profit: 270 },
      { month: "2026-04", sales: 0, expenses: 0, profit: 0 },
      { month: "2026-05", sales: 4_000_000_000, expenses: 5, profit: 3_999_999_995 },
      { month: "2026-06", sales: 411, expenses: 4_000_000_000, profit: -3_999_999_589 },
    ],
  });
});

test("a start after the end gives no month, also inside one month", async () => {
  const report = await desk.read({ slug: "monthly-profit", query: { from: "2026-03-20", to: "2026-03-10" } });

  expect(report).toEqual({ columns: COLUMNS, rows: [] });
});
