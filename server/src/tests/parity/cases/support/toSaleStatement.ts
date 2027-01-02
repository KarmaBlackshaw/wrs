import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toDrawerSessionId } from "./toDrawerSessionId.ts";
import { toSaleId } from "./toSaleId.ts";

type TSaleSetup = {
  n: number;
  id?: string;
  customer?: number | null;
  at?: string;
  amount?: number;
  type?: "cash" | "e_wallet" | "credit";
  isVoided?: boolean;
};

export const toSaleStatement = ({ n, id = toSaleId(n), customer = 1, at = SETUP_TIME, amount = 1000, type = "credit", isVoided = false }: TSaleSetup) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, customer_id, amount, payment_type, voided_at)
    values ('${id}', '${at}', '${SETUP_TIME}', '${toDrawerSessionId(9)}', ${customer === null ? "null" : `'${toCustomerId(customer)}'`}, ${amount},
      '${type}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
