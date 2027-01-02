import { afterAll, beforeAll, expect, test } from "vitest";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const ICE_CATEGORY_ID = toReportId(1401);

const COLUMNS = toExpectedColumns([
  ["date", "Date", "date"],
  ["category", "Category", "text"],
  ["amount", "Amount", "money"],
  ["paidBy", "Paid by", "text"],
  ["source", "Source", "text"],
  ["note", "Note", "text"],
]);

let desk: TReports;

beforeAll(async () => {
  desk = await openReports();
  const { db, ids } = desk;
  const { from, to } = REPORT_EDGES;

  await insertExpenseCategory({ db, id: ICE_CATEGORY_ID, name: "Ice, salt", isActive: false });

  const spend = ({ slot, ...expense }: Omit<Parameters<typeof insertExpense>[0], "db" | "id" | "categoryId"> & { slot: number; categoryId?: string }) =>
    insertExpense({ db, id: toReportId(slot), categoryId: ids.category, ...expense });

  await spend({ slot: 1418, amount: 2_147_483_647, date: from, paidBy: ids.cora, createdAt: "2026-06-01T00:00:00Z" });

  await spend({
    slot: 1412,
    categoryId: ICE_CATEGORY_ID,
    amount: 202,
    date: to,
    paidBy: ids.rico,
    source: "drawer",
    note: "Fuel",
    createdAt: "2026-05-01T00:00:00Z",
  });

  await spend({ slot: 1414, amount: 404, date: from, paidBy: ids.ben, createdAt: "2026-06-02T00:00:00Z" });
  await spend({ slot: 1413, amount: 303, date: from, paidBy: ids.ben, createdAt: "2026-06-02T00:00:00Z" });
  await spend({ slot: 1415, amount: 505, date: from, paidBy: ids.cora, deletedAt: "2026-06-11T00:00:00Z" });
  await spend({ slot: 1416, amount: 606, date: "2026-06-09", paidBy: ids.cora });
  await spend({ slot: 1417, amount: 707, date: "2026-06-12", paidBy: ids.cora });
});

afterAll(async () => {
  await desk.db.destroy();
});

test("lists the expenses dated in the range by date, then by entry time and id, without the deleted ones", async () => {
  const { from, to } = REPORT_EDGES;

  const report = await desk.read({ slug: "expenses", query: { from, to } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { date: to, category: "Ice, salt", amount: 202, paidBy: "Rico Santos", source: "Drawer", note: "Fuel" },
      { date: from, category: "Daily report category", amount: 404, paidBy: "Ben Uy", source: "Owner", note: null },
      { date: from, category: "Daily report category", amount: 303, paidBy: "Ben Uy", source: "Owner", note: null },
      { date: from, category: "Daily report category", amount: 2_147_483_647, paidBy: "Cora Reyes", source: "Owner", note: null },
    ],
  });
});
