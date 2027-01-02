import { REPORT_EDGES } from "../../../db/support/reportEdges.ts";
import type { TWrittenCase } from "../../types.ts";
import { CASHIER_ID, RIDER_ID, WASHER_ID } from "../support/employeeIds.ts";
import { SETUP_TIME } from "../support/setupTime.ts";
import { toDrawerSessionStatement } from "../support/toDrawerSessionStatement.ts";
import { toExpenseCategoryStatement } from "../support/toExpenseCategoryStatement.ts";
import { toExpenseStatement } from "../support/toExpenseStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";

const { from, to } = REPORT_EDGES;

const ROWS = [
  toDrawerSessionStatement({ n: 1, closedAt: SETUP_TIME }),
  toExpenseCategoryStatement({ n: 1, name: "Parity supplies" }),
  toExpenseCategoryStatement({ n: 2, name: "Ice, salt", isActive: false }),
  toExpenseStatement({ n: 1, amount: 2_147_483_647, date: from, paidBy: CASHIER_ID, createdAt: "2026-06-01T00:00:00Z" }),
  toExpenseStatement({
    n: 2,
    category: 2,
    amount: 202,
    date: to,
    paidBy: RIDER_ID,
    source: "drawer",
    session: 1,
    note: "Fuel",
    createdAt: "2026-05-01T00:00:00Z",
  }),
  toExpenseStatement({ n: 3, amount: 303, date: from, paidBy: WASHER_ID, createdAt: "2026-06-02T00:00:00Z" }),
  toExpenseStatement({ n: 4, amount: 404, date: from, paidBy: WASHER_ID, createdAt: "2026-06-02T00:00:00Z" }),
  toExpenseStatement({ n: 5, amount: 505, date: from, deletedAt: SETUP_TIME }),
  toExpenseStatement({ n: 6, amount: 606, date: "2026-06-09" }),
  toExpenseStatement({ n: 7, amount: 707, date: "2026-06-12" }),
];

export const expensesCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: "expenses", query: { from, to }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: "expenses", query: { from: "2030-01-01", to: "2030-01-02" }, setup: ROWS }),
];
