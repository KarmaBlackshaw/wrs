import type { TShortageSource } from "@wrs/contract/shortage";
import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toPayRunId } from "./toPayRunId.ts";
import { toShortageId } from "./toShortageId.ts";
import { toSqlText } from "./toSqlText.ts";

type TShortageSetup = {
  n: number;
  employeeId: string;
  cash: number;
  source?: TShortageSource;
  createdAt?: string;
  excludedRun?: number;
  deductedRun?: number;
  isDismissed?: boolean;
};

const toRunText = (run?: number) => toSqlText(run === undefined ? undefined : toPayRunId(run));

export const toShortageStatement = ({
  n,
  employeeId,
  cash,
  source = "trip",
  createdAt = SETUP_TIME,
  excludedRun,
  deductedRun,
  isDismissed = false,
}: TShortageSetup) =>
  `insert into public.shortages
    (id, created_at, updated_at, employee_id, source, ref_id, cash, containers, excluded_run_id, deducted_run_id, dismissed_at, dismissed_by)
    values ('${toShortageId(n)}', '${createdAt}', '${SETUP_TIME}', '${employeeId}', '${source}', '${toShortageId(n)}', ${cash}, 0,
      ${toRunText(excludedRun)}, ${toRunText(deductedRun)}, ${isDismissed ? `'${SETUP_TIME}', '${OWNER_ID}'` : "null, null"})`;
