import { OWNER_ID } from "../../constants/employees.ts";
import { CLEAR_DRAWER } from "./clearDrawer.ts";
import { toCustomerStatement } from "./toCustomerStatement.ts";
import { toDrawerSessionStatement } from "./toDrawerSessionStatement.ts";

export const COUNTER_SHELF = [
  ...CLEAR_DRAWER,
  "delete from public.container_movements",
  "update public.container_types set deposit_amount = case code when 'round' then 20000 else 15000 end",
  toDrawerSessionStatement({ n: 1 }),
  toDrawerSessionStatement({ n: 2, cashierId: OWNER_ID }),
  toCustomerStatement({ n: 1, lastName: "Plain" }),
  toCustomerStatement({ n: 2, lastName: "Credit", isCreditEnabled: true }),
  toCustomerStatement({ n: 3, lastName: "Waived", isDepositWaived: true }),
];
