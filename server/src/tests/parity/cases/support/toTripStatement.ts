import type { TTripStatus } from "@wrs/contract/trip";
import { OWNER_ID } from "../../constants/employees.ts";
import { RIDER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toSqlText } from "./toSqlText.ts";
import { toTripId } from "./toTripId.ts";

export type TTripSetup = {
  n: number;
  loadedAt: string;
  riderId?: string;
  createdBy?: string;
  status?: TTripStatus;
  endedAt?: string;
  returnedAt?: string;
  receivedBy?: string;
  sessionId?: string;
  cashRemitted?: number;
  reconciledBy?: string;
  reconciledAt?: string;
};

export const toTripStatement = ({
  n,
  loadedAt,
  riderId = RIDER_ID,
  createdBy = OWNER_ID,
  status = "reconciled",
  endedAt,
  returnedAt,
  receivedBy,
  sessionId,
  cashRemitted,
  reconciledBy,
  reconciledAt,
}: TTripSetup) =>
  `insert into public.trips (id, created_at, updated_at, rider_id, created_by, status, loaded_at, ended_at, returned_at, received_by,
      received_drawer_session_id, cash_remitted, reconciled_by, reconciled_at)
    values ('${toTripId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${riderId}', '${createdBy}', '${status}', '${loadedAt}', ${toSqlText(endedAt)},
      ${toSqlText(returnedAt)}, ${toSqlText(receivedBy)}, ${toSqlText(sessionId)}, ${cashRemitted ?? "null"}, ${toSqlText(reconciledBy)},
      ${toSqlText(reconciledAt)})`;
