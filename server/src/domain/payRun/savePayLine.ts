import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TComputedPayLine } from "./computePayLine.ts";

type TSavePayLineOptions = { runId: string; employeeId: string; line: TComputedPayLine };

export const savePayLine = async (trx: Transaction<TDatabase>, { runId, employeeId, line }: TSavePayLineOptions) => {
  await trx
    .insertInto("pay_lines")
    .values({
      run_id: runId,
      employee_id: employeeId,
      days_worked: line.daysWorked,
      days_worked_override: line.daysWorkedOverride,
      delivered: line.delivered,
      base: line.base,
      incentive: line.incentive,
      adjustments: line.adjustmentsTotal,
      deductions: JSON.stringify(line.deductions),
      credit_held: line.creditHeld,
      credit_recovered: line.creditRecovered,
      paid_leave_days: line.paidLeaveDays,
      unpaid_leave_days: line.unpaidLeaveDays,
      carried_over: line.carriedOver,
      net: line.net,
    })
    .onConflict((conflict) =>
      conflict.columns(["run_id", "employee_id"]).doUpdateSet(({ ref }) => ({
        days_worked: ref("excluded.days_worked"),
        days_worked_override: ref("excluded.days_worked_override"),
        delivered: ref("excluded.delivered"),
        base: ref("excluded.base"),
        incentive: ref("excluded.incentive"),
        adjustments: ref("excluded.adjustments"),
        deductions: ref("excluded.deductions"),
        credit_held: ref("excluded.credit_held"),
        credit_recovered: ref("excluded.credit_recovered"),
        paid_leave_days: ref("excluded.paid_leave_days"),
        unpaid_leave_days: ref("excluded.unpaid_leave_days"),
        carried_over: ref("excluded.carried_over"),
        net: ref("excluded.net"),
      }))
    )
    .execute();
};
