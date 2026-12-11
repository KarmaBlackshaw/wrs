import { type TPermission } from "../permission.ts";

export const PERMISSION_IMPLIES: Partial<Record<TPermission, TPermission>> = {
  "sales.manage": "sales.view",
  "sales.customers_manage": "sales.customers_view",
  "trips.manage": "trips.view",
  "inventory.manage": "inventory.view",
  "expenses.manage": "expenses.view",
  "receivables.manage": "receivables.view",
  "receipts.manage": "receipts.view",
  "payroll.manage": "payroll.view",
  "staff.manage": "staff.view",
  "staff.roles": "staff.view",
};
