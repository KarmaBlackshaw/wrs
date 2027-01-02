import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";

type TPaymentSetup = { n: number; customer: number; amount: number; at: string; isVoided?: boolean };

export const toPaymentStatement = ({ n, customer, amount, at, isVoided = false }: TPaymentSetup) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, voided_at)
    values ('00000000-0000-4000-a724-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${toCustomerId(customer)}', ${amount}, '${OWNER_ID}',
      'owner', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
