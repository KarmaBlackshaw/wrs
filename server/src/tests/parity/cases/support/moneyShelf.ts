import { OWNER_ID } from "../../constants/employees.ts";
import { CLEAR_DRAWER } from "./clearDrawer.ts";
import { toCustomerStatement } from "./toCustomerStatement.ts";
import { toDrawerSessionStatement } from "./toDrawerSessionStatement.ts";

const TABLES = ["credit_adjustments", "payments", "walk_in_sale_lines", "walk_in_sales", "delivery_lines", "deliveries", "trip_lines", "trips", "customers"];

export const MONEY_SHELF = [
  ...CLEAR_DRAWER,
  ...TABLES.map((table) => `delete from public.${table}`),
  toCustomerStatement({ n: 1, firstName: "Carla", lastName: "Cruz" }),
  toCustomerStatement({ n: 2, firstName: "Ben", lastName: "Santos" }),
  toDrawerSessionStatement({ n: 1 }),
  toDrawerSessionStatement({ n: 2, cashierId: OWNER_ID }),
];
