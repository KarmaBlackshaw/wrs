import { OWNER_ID } from "../../constants/employees.ts";
import { RIDER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toSqlText } from "./toSqlText.ts";
import { toStockProductId } from "./toStockProductId.ts";
import { toTripId } from "./toTripId.ts";

export type TTripLineSetup = { product: number; loaded: number; returnedFull?: number; returnedEmpty?: number };

type TTripSetup = {
  n: number;
  riderId?: string;
  createdBy?: string;
  status?: "open" | "returning" | "returned" | "reconciled";
  loadedAt?: string;
  endedAt?: string;
  returnedAt?: string;
  receivedBy?: string;
  sessionId?: string;
  cashRemitted?: number;
  reconciledBy?: string;
  reconciledAt?: string;
  lines?: readonly TTripLineSetup[];
};

export const toTripStatements = ({
  n,
  riderId = RIDER_ID,
  createdBy = OWNER_ID,
  status = "open",
  loadedAt = SETUP_TIME,
  endedAt,
  returnedAt,
  receivedBy,
  sessionId,
  cashRemitted,
  reconciledBy,
  reconciledAt,
  lines = [],
}: TTripSetup) => [
  `insert into public.trips (id, created_at, updated_at, rider_id, created_by, status, loaded_at, ended_at, returned_at, received_by,
      received_drawer_session_id, cash_remitted, reconciled_by, reconciled_at)
    values ('${toTripId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${riderId}', '${createdBy}', '${status}', '${loadedAt}', ${toSqlText(endedAt)},
      ${toSqlText(returnedAt)}, ${toSqlText(receivedBy)}, ${toSqlText(sessionId)}, ${cashRemitted ?? "null"}, ${toSqlText(reconciledBy)},
      ${toSqlText(reconciledAt)})`,
  ...lines.map(
    ({ product, loaded, returnedFull, returnedEmpty }) =>
      `insert into public.trip_lines (trip_id, product_id, loaded, returned_full, returned_empty)
        values ('${toTripId(n)}', '${toStockProductId(product)}', ${loaded}, ${returnedFull ?? "null"}, ${returnedEmpty ?? "null"})`
  ),
];
