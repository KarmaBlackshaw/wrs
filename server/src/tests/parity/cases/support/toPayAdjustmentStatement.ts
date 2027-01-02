import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toPayRunId } from "./toPayRunId.ts";

type TPayAdjustmentSetup = { n: number; run: number; employeeId: string; amount: number; createdAt?: string };

export const toPayAdjustmentStatement = ({ n, run, employeeId, amount, createdAt = SETUP_TIME }: TPayAdjustmentSetup) =>
  `insert into public.pay_line_adjustments (id, created_at, updated_at, run_id, employee_id, amount, reason, created_by)
    values ('00000000-0000-4000-b552-${String(n).padStart(12, "0")}', '${createdAt}', '${SETUP_TIME}', '${toPayRunId(run)}', '${employeeId}', ${amount},
      'Adjustment ${n}', '${OWNER_ID}')`;
