import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toDrawerSessionId } from "./toDrawerSessionId.ts";
import { toSaleId } from "./toSaleId.ts";

export type TCounterSaleSetup = {
  n: number;
  drawer?: number;
  customer?: number | null;
  amount?: number;
  type?: "cash" | "e_wallet" | "credit";
  isVoided?: boolean;
};

export const toCounterSaleStatement = ({ n, drawer = 3, customer = 1, amount = 9100, type = "cash", isVoided = false }: TCounterSaleSetup) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, customer_id, amount, payment_type, voided_at)
    values ('${toSaleId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${toDrawerSessionId(drawer)}', ${customer === null ? "null" : `'${toCustomerId(customer)}'`},
      ${amount}, '${type}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
