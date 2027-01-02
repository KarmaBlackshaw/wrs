import type { TPayLineDeduction } from "@wrs/contract/payroll";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertPayLineOptions = {
  db: Kysely<TDatabase>;
  runId: string;
  employeeId: string;
  daysWorkedOverride?: number;
  base?: number;
  incentive?: number;
  adjustments?: number;
  deductions?: readonly TPayLineDeduction[];
  creditHeld?: number;
  creditRecovered?: number;
  carriedOver?: number;
  net?: number;
};

export const insertPayLine = async ({
  db,
  runId,
  employeeId,
  daysWorkedOverride,
  base = 0,
  incentive = 0,
  adjustments = 0,
  deductions = [],
  creditHeld = 0,
  creditRecovered = 0,
  carriedOver = 0,
  net = 0,
}: TInsertPayLineOptions) => {
  await db
    .insertInto("pay_lines")
    .values({
      run_id: runId,
      employee_id: employeeId,
      days_worked_override: daysWorkedOverride,
      base,
      incentive,
      adjustments,
      deductions: JSON.stringify(deductions),
      credit_held: creditHeld,
      credit_recovered: creditRecovered,
      carried_over: carriedOver,
      net,
    })
    .execute();
};
