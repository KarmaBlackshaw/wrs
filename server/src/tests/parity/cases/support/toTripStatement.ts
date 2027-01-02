import type { TTripStatus } from "@wrs/contract/trip";
import { OWNER_ID } from "../../constants/employees.ts";
import { RIDER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toTripId } from "./toTripId.ts";

type TTripSetup = { n: number; loadedAt: string; riderId?: string; status?: TTripStatus };

export const toTripStatement = ({ n, loadedAt, riderId = RIDER_ID, status = "reconciled" }: TTripSetup) =>
  `insert into public.trips (id, created_at, updated_at, rider_id, created_by, status, loaded_at)
    values ('${toTripId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${riderId}', '${OWNER_ID}', '${status}', '${loadedAt}')`;
