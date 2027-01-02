import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toSqlText } from "./toSqlText.ts";

type TPlace = "station" | "customer" | "rider" | "external";

export type TVoidMovementSetup = {
  n: number;
  refType: string;
  refId: string;
  type: "to_customer" | "returned" | "collected" | "filled";
  qty: number;
  from: TPlace;
  to: TPlace;
  containerType?: "round" | "slim";
  isFull?: boolean;
  riderId?: string;
  customerId?: string;
};

export const toVoidMovementStatement = ({
  n,
  refType,
  refId,
  type,
  qty,
  from,
  to,
  containerType = "round",
  isFull = true,
  riderId,
  customerId,
}: TVoidMovementSetup) =>
  `insert into public.container_movements (id, created_at, updated_at, type, container_type, qty, "full", from_location, to_location, rider_id,
      customer_id, reason, ref_type, ref_id, created_by)
    values ('00000000-0000-4000-a792-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${type}', '${containerType}', ${qty}, ${isFull},
      '${from}', '${to}', ${toSqlText(riderId)}, ${toSqlText(customerId)}, 'moved', '${refType}', '${refId}', '${OWNER_ID}')`;
