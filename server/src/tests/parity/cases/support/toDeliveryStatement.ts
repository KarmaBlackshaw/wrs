import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";

export type TDeliverySetup = {
  n: number;
  customer: number;
  at: string;
  amount?: number;
  type?: "cash" | "e_wallet" | "credit";
  isVoided?: boolean;
  tripId?: string;
};

export const toDeliveryStatement = ({
  n,
  customer,
  at,
  amount = 1000,
  type = "credit",
  isVoided = false,
  tripId = "00000000-0000-4000-a721-000000000001",
}: TDeliverySetup) =>
  `insert into public.deliveries (id, created_at, updated_at, trip_id, customer_id, amount, payment_type, voided_at)
    values ('00000000-0000-4000-a720-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${tripId}',
      '${toCustomerId(customer)}', ${amount}, '${type}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
