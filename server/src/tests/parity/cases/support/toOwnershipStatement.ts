import type { TOwnershipEvent } from "@wrs/contract/customer";
import { OWNER_ID } from "../../constants/employees.ts";
import { RIDER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";

type TOwnershipSetup = { n: number; customer?: number; event?: TOwnershipEvent; riderId?: string | null; by?: string; createdAt?: string };

export const toOwnershipStatement = ({ n, customer = 1, event = "assigned", riderId = RIDER_ID, by = OWNER_ID, createdAt = SETUP_TIME }: TOwnershipSetup) =>
  `insert into public.customer_ownerships (id, created_at, updated_at, customer_id, rider_id, event, by_employee_id)
    values ('00000000-0000-4000-a740-${String(n).padStart(12, "0")}', '${createdAt}', '${SETUP_TIME}', '${toCustomerId(customer)}',
      ${riderId === null ? "null" : `'${riderId}'`}, '${event}', '${by}')`;
