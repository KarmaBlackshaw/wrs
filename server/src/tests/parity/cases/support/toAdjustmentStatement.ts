import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toAdjustmentId } from "./toAdjustmentId.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toSqlText } from "./toSqlText.ts";

type TAdjustmentSetup = { n: number; id?: string; customer?: number; at?: string; amount: number; reason?: string };

export const toAdjustmentStatement = ({ n, id = toAdjustmentId(n), customer = 1, at = SETUP_TIME, amount, reason = "Correction" }: TAdjustmentSetup) =>
  `insert into public.credit_adjustments (id, created_at, updated_at, customer_id, amount, reason, created_by)
    values ('${id}', '${at}', '${SETUP_TIME}', '${toCustomerId(customer)}', ${amount}, ${toSqlText(reason)}, '${OWNER_ID}')`;
