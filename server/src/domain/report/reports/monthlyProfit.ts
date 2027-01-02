import { defineReport } from "../defineReport.ts";
import { readExpensesTotals } from "../readExpensesTotals.ts";
import { readMonthParts } from "../readMonthParts.ts";
import { readSalesTotals } from "../readSalesTotals.ts";
import { toDateRange } from "../toDateRange.ts";

export const monthlyProfit = defineReport({
  columns: {
    month: { label: "Month", format: "text" },
    sales: { label: "Sales", format: "money" },
    expenses: { label: "Expenses", format: "money" },
    profit: { label: "Profit", format: "money" },
  },
  readRows: async ({ trx }, { from, to }) => {
    const parts = await readMonthParts(trx, { from, to });
    const rows = [];

    for (const part of parts) {
      const range = toDateRange(part);
      const sales = await readSalesTotals(trx, range);
      const expenses = await readExpensesTotals(trx, range);

      rows.push({ month: part.month, sales: sales.value, expenses: expenses.value, profit: sales.value - expenses.value });
    }

    return rows;
  },
});
