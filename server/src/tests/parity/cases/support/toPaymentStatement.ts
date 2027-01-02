import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toPaymentId } from "./toPaymentId.ts";
import { toSqlText } from "./toSqlText.ts";

type TPaymentSetup = {
  n: number;
  id?: string;
  customer?: number;
  at?: string;
  amount: number;
  method?: "cash" | "e_wallet";
  source?: "drawer" | "trip" | "owner";
  collectedBy?: string;
  tripId?: string;
  drawerSessionId?: string;
  isVoided?: boolean;
};

export const toPaymentStatement = ({
  n,
  id = toPaymentId(n),
  customer = 1,
  at = SETUP_TIME,
  amount,
  method = "cash",
  source = "owner",
  collectedBy = OWNER_ID,
  tripId,
  drawerSessionId,
  isVoided = false,
}: TPaymentSetup) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, trip_id, drawer_session_id, method, voided_at)
    values ('${id}', '${at}', '${SETUP_TIME}', '${toCustomerId(customer)}', ${amount}, '${collectedBy}', '${source}', ${toSqlText(tripId)},
      ${toSqlText(drawerSessionId)}, '${method}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
