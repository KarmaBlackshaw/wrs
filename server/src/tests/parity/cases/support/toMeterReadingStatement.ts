import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TMeterReadingSetup = { n: number; liters: number; at?: string; createdAt?: string };

export const toMeterReadingStatement = ({ n, liters, at = SETUP_TIME, createdAt = at }: TMeterReadingSetup) =>
  `insert into public.meter_readings (id, created_at, updated_at, liters, at, logged_by)
    values ('00000000-0000-4000-a840-${String(n).padStart(12, "0")}', '${createdAt}', '${SETUP_TIME}', ${liters}, '${at}', '${OWNER_ID}')`;
