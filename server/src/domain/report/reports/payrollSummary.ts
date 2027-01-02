import { selectPayLines } from "../../payRun/selectPayLines.ts";
import { toPayLine } from "../../payRun/toPayLine.ts";
import { defineReport } from "../defineReport.ts";

export const payrollSummary = defineReport({
  columns: {
    period: { label: "Period", format: "text" },
    employee: { label: "Employee", format: "text" },
    base: { label: "Base", format: "money" },
    incentive: { label: "Incentive", format: "money" },
    deductions: { label: "Deductions", format: "money" },
    net: { label: "Net", format: "money" },
  },
  readRows: async ({ trx }, { from, to }) => {
    const rows = await selectPayLines(trx)
      .innerJoin("pay_runs as r", "r.id", "l.run_id")
      .select(["r.period_start as periodStart", "r.period_end as periodEnd"])
      .where("r.status", "=", "finalized")
      .where("r.period_start", "<=", to)
      .where("r.period_end", ">=", from)
      .orderBy("r.period_start", "desc")
      .orderBy("r.id")
      .orderBy("e.last_name", (order) => order.collate("und-x-icu"))
      .orderBy("e.first_name", (order) => order.collate("und-x-icu"))
      .orderBy("e.id")
      .execute();

    return rows.map((row) => {
      const { employeeName, base, incentive, deductionsTotal, net } = toPayLine(row);

      return { period: `${row.periodStart} - ${row.periodEnd}`, employee: employeeName, base, incentive, deductions: deductionsTotal, net };
    });
  },
});
