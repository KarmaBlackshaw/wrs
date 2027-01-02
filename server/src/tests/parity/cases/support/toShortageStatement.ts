import { SETUP_TIME } from "./setupTime.ts";
import { RIDER_ID } from "./employeeIds.ts";
import { toShortageId } from "./toShortageId.ts";
import { toSqlText } from "./toSqlText.ts";
import { toTripId } from "./toTripId.ts";

type TShortageSetup = { n: number; trip?: number; source?: "trip" | "drawer"; createdAt?: string; dismissedAt?: string };

export const toShortageStatement = ({ n, trip = 1, source = "trip", createdAt = SETUP_TIME, dismissedAt }: TShortageSetup) =>
  `insert into public.shortages (id, created_at, updated_at, employee_id, source, ref_id, cash, containers, dismissed_at)
    values ('${toShortageId(n)}', '${createdAt}', '${SETUP_TIME}', '${RIDER_ID}', '${source}', '${toTripId(trip)}', 100, 1, ${toSqlText(dismissedAt)})`;
