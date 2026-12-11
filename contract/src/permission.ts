import { z } from "zod";

export const permissionSchema = z.enum([
  "sales.view",
  "sales.manage",
  "sales.counter",
  "sales.customers_view",
  "sales.customers_manage",
  "trips.view",
  "trips.manage",
  "trips.dispatch",
  "trips.drive",
  "inventory.view",
  "inventory.manage",
  "inventory.stock",
  "inventory.logs",
  "expenses.view",
  "expenses.manage",
  "expenses.record",
  "receivables.view",
  "receivables.manage",
  "receivables.collect",
  "reports.view",
  "receipts.view",
  "receipts.manage",
  "payroll.view",
  "payroll.manage",
  "staff.view",
  "staff.manage",
  "staff.roles",
  "staff.settings",
]);

export const permissionAreaSchema = z.enum(["sales", "trips", "inventory", "expenses", "receivables", "reports", "receipts", "payroll", "staff"]);

export type TPermission = z.infer<typeof permissionSchema>;
export type TPermissionArea = z.infer<typeof permissionAreaSchema>;
