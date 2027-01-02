import type { TPayFrequency } from "@wrs/contract/employee";
import type { TPayRunStatus } from "@wrs/contract/payroll";
import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toPayRunId } from "./toPayRunId.ts";

type TPayRunSetup = {
  n: number;
  start: string;
  end: string;
  frequency?: TPayFrequency;
  status?: TPayRunStatus;
  finalizedById?: string;
  finalizedAt?: string;
};

export const toPayRunStatement = (setup: TPayRunSetup) => {
  const { n, start, end, frequency = "semi_monthly", status = "draft", finalizedById = OWNER_ID, finalizedAt = SETUP_TIME } = setup;
  const isFinalized = status === "finalized";

  return `insert into public.pay_runs (id, created_at, updated_at, frequency, period_start, period_end, status, finalized_by, finalized_at)
    values ('${toPayRunId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${frequency}', '${start}', '${end}', '${status}',
      ${isFinalized ? `'${finalizedById}'` : "null"}, ${isFinalized ? `'${finalizedAt}'` : "null"})`;
};
