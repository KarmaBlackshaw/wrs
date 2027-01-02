import { EXPENSE_SOURCE_LABEL } from "@wrs/contract/labels/expense";
import { selectExpenses } from "../../expense/selectExpenses.ts";
import { toExpense } from "../../expense/toExpense.ts";
import { defineReport } from "../defineReport.ts";

export const expenses = defineReport({
  columns: {
    date: { label: "Date", format: "date" },
    category: { label: "Category", format: "text" },
    amount: { label: "Amount", format: "money" },
    paidBy: { label: "Paid by", format: "text" },
    source: { label: "Source", format: "text" },
    note: { label: "Note", format: "text" },
  },
  readRows: async ({ trx }, { from, to }) => {
    const rows = await selectExpenses(trx)
      .where("x.deleted_at", "is", null)
      .where("x.date", ">=", from)
      .where("x.date", "<=", to)
      .orderBy("x.date", "desc")
      .orderBy("x.created_at", "desc")
      .orderBy("x.id", "desc")
      .execute();

    return rows.map(toExpense).map(({ date, categoryName, amount, paidByName, source, note }) => ({
      date,
      category: categoryName,
      amount,
      paidBy: paidByName,
      source: EXPENSE_SOURCE_LABEL[source],
      note,
    }));
  },
});
