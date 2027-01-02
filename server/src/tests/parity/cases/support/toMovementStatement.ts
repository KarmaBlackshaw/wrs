import type { TLocationKind, TMovementType } from "@wrs/contract/container";
import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toSqlText } from "./toSqlText.ts";

type TMovementSetup = {
  n: number;
  at: string;
  type: TMovementType;
  containerType: string;
  qty: number;
  isFull: boolean;
  from: TLocationKind;
  to: TLocationKind;
  riderId?: string;
  customer?: number;
};

export const toMovementStatement = ({ n, at, type, containerType, qty, isFull, from, to, riderId, customer }: TMovementSetup) =>
  `insert into public.container_movements (id, created_at, updated_at, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id,
      created_by)
    values ('00000000-0000-4000-b550-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${type}', ${toSqlText(containerType)}, ${qty}, ${isFull},
      '${from}', '${to}', ${toSqlText(riderId)}, ${toSqlText(customer === undefined ? undefined : toCustomerId(customer))}, '${OWNER_ID}')`;
