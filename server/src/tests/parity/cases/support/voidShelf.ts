import { OWNER_ID } from "../../constants/employees.ts";
import { CLEAR_STOCK } from "./clearStock.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toConsumableStatement } from "./toConsumableStatement.ts";
import { toCustomerStatement } from "./toCustomerStatement.ts";
import { toDrawerSessionStatement } from "./toDrawerSessionStatement.ts";
import { toSettingStatement } from "./toSettingStatement.ts";
import { toStockProductStatement } from "./toStockProductStatement.ts";

const TABLES = [
  "void_refunds",
  "voids",
  "shortages",
  "deposit_entries",
  "payments",
  "credit_adjustments",
  "container_movements",
  "walk_in_sale_lines",
  "walk_in_sales",
  "delivery_lines",
  "deliveries",
  "trip_lines",
  "trips",
  "expenses",
  "drawer_sessions",
  "customers",
];

export const VOID_SHELF = [
  ...TABLES.map((table) => `delete from public.${table}`),
  ...CLEAR_STOCK,
  "delete from public.settings where key = 'void.approvalThreshold'",
  toSettingStatement({ key: "void.approvalThreshold", value: 50_000, effectiveFrom: SETUP_TIME }),
  toCustomerStatement({ n: 1, firstName: " Ana  Maria ", lastName: "de la Cruz " }),
  toCustomerStatement({ n: 2, firstName: "Ben", lastName: "Santos", isCreditEnabled: true, creditLimit: 22_000, isDepositWaived: true }),
  toDrawerSessionStatement({ n: 1, openedAt: "2026-06-15T00:00:00.000Z", openingCash: 100_000 }),
  toDrawerSessionStatement({ n: 2, cashierId: OWNER_ID, openedAt: "2026-06-15T02:00:00.000Z", openingCash: 200_000 }),
  toDrawerSessionStatement({
    n: 3,
    openedAt: "2026-06-14T00:00:00.000Z",
    closedAt: "2026-06-14T10:00:00.000Z",
    countedCash: 300,
    expectedCash: 300,
    variance: 0,
  }),
  toStockProductStatement({ n: 1, name: "B vd", containerType: "round" }),
  toStockProductStatement({ n: 2, name: "a vd", containerType: "slim" }),
  toStockProductStatement({ n: 3, name: "Same" }),
  toStockProductStatement({ n: 4, name: "Same" }),
  toConsumableStatement({ n: 1 }),
  toConsumableStatement({ n: 2 }),
];
