import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";

type TContainerMovementSetup = { n: number; customer: number; qty: number; containerType?: string; isReturn?: boolean };

export const toContainerMovementStatement = ({ n, customer, qty, containerType = "round", isReturn = false }: TContainerMovementSetup) => {
  const move = isReturn ? "'returned', 'customer', 'station'" : "'to_customer', 'station', 'customer'";

  return `insert into public.container_movements
    (id, created_at, updated_at, container_type, qty, "full", customer_id, created_by, type, from_location, to_location)
    values ('00000000-0000-4000-a742-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${containerType}', ${qty}, ${!isReturn},
      '${toCustomerId(customer)}', '${OWNER_ID}', ${move})`;
};
