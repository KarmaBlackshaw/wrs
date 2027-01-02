import type { TShortageSource } from "@wrs/contract/shortage";
import { OWNER_ID } from "../../constants/employees.ts";
import { RIDER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toPayRunId } from "./toPayRunId.ts";
import { toShortageId } from "./toShortageId.ts";
import { toSqlText } from "./toSqlText.ts";
import { toTripId } from "./toTripId.ts";

type TShortageSetup = {
  n: number;
  trip?: number;
  employeeId?: string;
  cash?: number;
  containers?: number;
  source?: TShortageSource;
  createdAt?: string;
  excludedRun?: number;
  deductedRun?: number;
  isDismissed?: boolean;
};

const toRunText = (run?: number) => toSqlText(run === undefined ? undefined : toPayRunId(run));

export const toShortageStatement = ({
  n,
  trip,
  employeeId = RIDER_ID,
  cash = 100,
  containers = 0,
  source = "trip",
  createdAt = SETUP_TIME,
  excludedRun,
  deductedRun,
  isDismissed = false,
}: TShortageSetup) =>
  `insert into public.shortages
    (id, created_at, updated_at, employee_id, source, ref_id, cash, containers, excluded_run_id, deducted_run_id, dismissed_at, dismissed_by)
    values ('${toShortageId(n)}', '${createdAt}', '${SETUP_TIME}', '${employeeId}', '${source}', '${trip === undefined ? toShortageId(n) : toTripId(trip)}', ${cash}, ${containers},
      ${toRunText(excludedRun)}, ${toRunText(deductedRun)}, ${isDismissed ? `'${SETUP_TIME}', '${OWNER_ID}'` : "null, null"})`;
