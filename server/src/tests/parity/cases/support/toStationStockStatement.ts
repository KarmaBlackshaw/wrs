import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TStationStockSetup = { n: number; containerType?: string; qty: number; isFull?: boolean };

export const toStationStockStatement = ({ n, containerType = "round", qty, isFull = true }: TStationStockSetup) =>
  `insert into public.container_movements (id, created_at, updated_at, type, container_type, qty, "full", from_location, to_location, created_by)
    values ('00000000-0000-4000-a751-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', 'purchased', '${containerType}', ${qty}, ${isFull},
      'external', 'station', '${OWNER_ID}')`;
