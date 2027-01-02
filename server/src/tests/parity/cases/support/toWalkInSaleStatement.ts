import type { TPaymentType } from "@wrs/contract/sale";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toDrawerSessionId } from "./toDrawerSessionId.ts";
import { toSqlText } from "./toSqlText.ts";
import { toWalkInId } from "./toWalkInId.ts";

type TWalkInSaleSetup = { n: number; at: string; amount: number; type: TPaymentType; session: number; customer?: number; isVoided?: boolean };

export const toWalkInSaleStatement = ({ n, at, amount, type, session, customer, isVoided = false }: TWalkInSaleSetup) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, customer_id, amount, payment_type, voided_at)
    values ('${toWalkInId(n)}', '${at}', '${SETUP_TIME}', '${toDrawerSessionId(session)}',
      ${toSqlText(customer === undefined ? undefined : toCustomerId(customer))}, ${amount}, '${type}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
