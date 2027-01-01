import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toDeliveryId } from "./toDeliveryId.ts";
import { toTripId } from "./toTripId.ts";

export type TDeliverySetup = {
  n: number;
  customer: number;
  at: string;
  trip?: number;
  amount?: number;
  type?: "cash" | "e_wallet" | "credit";
  isVoided?: boolean;
};

export const toDeliveryStatement = ({ n, customer, at, trip = 1, amount = 1000, type = "credit", isVoided = false }: TDeliverySetup) =>
  `insert into public.deliveries (id, created_at, updated_at, trip_id, customer_id, amount, payment_type, voided_at)
    values ('${toDeliveryId(n)}', '${at}', '${SETUP_TIME}', '${toTripId(trip)}',
      '${toCustomerId(customer)}', ${amount}, '${type}', ${isVoided ? `'${SETUP_TIME}'` : "null"})`;
