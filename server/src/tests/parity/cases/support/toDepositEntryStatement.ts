import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toSqlText } from "./toSqlText.ts";

type TDepositEntrySetup = {
  n: number;
  customer?: number;
  containerType?: string;
  amount: number;
  kind?: "collected" | "refunded" | "forfeited" | "waived";
  method?: "cash" | "e_wallet";
  tripId?: string;
  drawerSessionId?: string;
  refType?: string;
  refId?: string;
};

export const toDepositEntryStatement = ({
  n,
  customer = 1,
  containerType = "round",
  amount,
  kind = "collected",
  method,
  tripId,
  drawerSessionId,
  refType,
  refId,
}: TDepositEntrySetup) =>
  `insert into public.deposit_entries (id, created_at, updated_at, customer_id, container_type, qty, amount, kind, created_by, method, trip_id,
      drawer_session_id, ref_type, ref_id)
    values ('00000000-0000-4000-a750-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${toCustomerId(customer)}', '${containerType}', 1,
      ${amount}, '${kind}', '${OWNER_ID}', ${toSqlText(method)}, ${toSqlText(tripId)}, ${toSqlText(drawerSessionId)}, ${toSqlText(refType)},
      ${toSqlText(refId)})`;
