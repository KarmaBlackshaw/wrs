import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";

export type TCustomerSetup = {
  n: number;
  firstName?: string;
  lastName?: string;
  phone?: string;
  address?: string;
  riderId?: string;
  status?: "pending" | "active";
  interval?: number;
  isCreditEnabled?: boolean;
  creditLimit?: number;
  isDepositWaived?: boolean;
  createdAt?: string;
};

export const toCustomerStatement = ({
  n,
  firstName = "Ana",
  lastName = `Reyes ${n}`,
  phone = `0900000${n}`,
  address = "Purok 1",
  riderId,
  status = "active",
  interval,
  isCreditEnabled = false,
  creditLimit,
  isDepositWaived = false,
  createdAt = SETUP_TIME,
}: TCustomerSetup) =>
  `insert into public.customers (id, created_at, updated_at, first_name, last_name, phone, address, rider_id, status,
      delivery_interval_days, credit_enabled, credit_limit, deposit_waived)
    values ('${toCustomerId(n)}', '${createdAt}', '${SETUP_TIME}', '${firstName}', '${lastName}', '${phone}', '${address}',
      ${riderId == null ? "null" : `'${riderId}'`}, '${status}', ${interval ?? "null"}, ${isCreditEnabled}, ${creditLimit ?? "null"}, ${isDepositWaived})`;
