import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { toPayRunId } from "./toPayRunId.ts";
import { toSqlText } from "./toSqlText.ts";

export type TPayLineSetup = {
  run: number;
  employeeId: string;
  daysWorked?: number;
  daysWorkedOverride?: number;
  delivered?: number;
  base?: number;
  incentive?: number;
  adjustments?: number;
  deductions?: readonly (Omit<TPayLineDeduction, "note"> & { note?: string })[];
  creditHeld?: number;
  creditRecovered?: number;
  paidLeaveDays?: number;
  unpaidLeaveDays?: number;
  carriedOver?: number;
  net?: number;
};

export const toPayLineStatement = ({
  run,
  employeeId,
  daysWorked = 0,
  daysWorkedOverride,
  delivered = 0,
  base = 1,
  incentive = 0,
  adjustments = 0,
  deductions = [],
  creditHeld = 0,
  creditRecovered = 0,
  paidLeaveDays = 0,
  unpaidLeaveDays = 0,
  carriedOver = 0,
  net = 1,
}: TPayLineSetup) =>
  `insert into public.pay_lines
    (run_id, employee_id, days_worked, days_worked_override, delivered, base, incentive, adjustments, deductions, credit_held, credit_recovered,
      paid_leave_days, unpaid_leave_days, carried_over, net)
    values ('${toPayRunId(run)}', '${employeeId}', ${daysWorked}, ${daysWorkedOverride ?? "null"}, ${delivered}, ${base}, ${incentive}, ${adjustments},
      ${toSqlText(JSON.stringify(deductions))}::jsonb, ${creditHeld}, ${creditRecovered}, ${paidLeaveDays}, ${unpaidLeaveDays}, ${carriedOver}, ${net})`;
