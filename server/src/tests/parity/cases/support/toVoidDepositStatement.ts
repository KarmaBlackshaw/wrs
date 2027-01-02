import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toDrawerSessionId } from "./toDrawerSessionId.ts";
import { toSqlText } from "./toSqlText.ts";

export type TVoidDepositSetup = {
  n: number;
  refType: string;
  refId: string;
  qty: number;
  amount: number;
  customer?: number;
  containerType?: "round" | "slim";
  kind?: "collected" | "refunded" | "forfeited" | "waived";
  method?: "cash" | "e_wallet";
  tripId?: string;
  drawer?: number;
};

export const toVoidDepositStatement = ({
  n,
  refType,
  refId,
  qty,
  amount,
  customer = 1,
  containerType = "round",
  kind = "collected",
  method = "cash",
  tripId,
  drawer,
}: TVoidDepositSetup) =>
  `insert into public.deposit_entries (id, created_at, updated_at, customer_id, container_type, qty, amount, kind, created_by, method, trip_id,
      drawer_session_id, ref_type, ref_id)
    values ('00000000-0000-4000-a793-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${toCustomerId(customer)}', '${containerType}', ${qty},
      ${amount}, '${kind}', '${OWNER_ID}', '${method}', ${toSqlText(tripId)}, ${toSqlText(drawer === undefined ? undefined : toDrawerSessionId(drawer))},
      '${refType}', '${refId}')`;
