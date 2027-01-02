import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toTripId } from "./toTripId.ts";

type TTripPaymentSetup = { n: number; trip?: number; amount: number; method?: "cash" | "e_wallet"; isVoided?: boolean };

export const toTripPaymentStatement = ({ n, trip = 1, amount, method = "cash", isVoided = false }: TTripPaymentSetup) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, trip_id, method, voided_at)
    values ('00000000-0000-4000-a762-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${toCustomerId(1)}', ${amount}, '${OWNER_ID}',
      'trip', '${toTripId(trip)}', '${method}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
