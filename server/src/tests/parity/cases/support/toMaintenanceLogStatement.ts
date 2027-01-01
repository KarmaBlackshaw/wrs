import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toConsumableId } from "./toConsumableId.ts";

type TMaintenanceLogSetup = { n: number; consumable?: number; meterLiters?: number; at?: string; createdAt?: string };

export const toMaintenanceLogStatement = ({ n, consumable = 1, meterLiters = 0, at = SETUP_TIME, createdAt = at }: TMaintenanceLogSetup) =>
  `insert into public.maintenance_logs (id, created_at, updated_at, consumable_id, at, meter_liters, logged_by)
    values ('00000000-0000-4000-a850-${String(n).padStart(12, "0")}', '${createdAt}', '${SETUP_TIME}', '${toConsumableId(consumable)}', '${at}', ${meterLiters}, '${OWNER_ID}')`;
