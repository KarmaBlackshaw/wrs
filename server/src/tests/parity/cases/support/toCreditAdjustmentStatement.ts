import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";

type TCreditAdjustmentSetup = { n: number; customer: number; amount: number; at: string };

export const toCreditAdjustmentStatement = ({ n, customer, amount, at }: TCreditAdjustmentSetup) =>
  `insert into public.credit_adjustments (id, created_at, updated_at, customer_id, amount, reason, created_by, seq) overriding system value
    values ('00000000-0000-4000-a725-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${toCustomerId(customer)}', ${amount}, 'Fix',
      '${OWNER_ID}', ${1000 + n})`;
