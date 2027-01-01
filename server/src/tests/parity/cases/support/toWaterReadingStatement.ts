import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TWaterReadingSetup = { n: number; at: string; tds?: number; ph?: number; createdAt?: string; loggedBy?: string };

export const toWaterReadingStatement = ({ n, at, tds = 7, ph, createdAt = SETUP_TIME, loggedBy = OWNER_ID }: TWaterReadingSetup) =>
  `insert into public.water_readings (id, created_at, updated_at, tds, ph, at, logged_by)
    values ('00000000-0000-4000-a860-${String(n).padStart(12, "0")}', '${createdAt}', '${SETUP_TIME}', ${tds}, ${ph ?? "null"}, '${at}', '${loggedBy}')`;
