import type { TPermission, TPermissionArea } from "@wrs/contract/permission";

export type TPermissionLevelRow = {
  label?: string;
  view: TPermission;
  manage?: TPermission;
};

export type TPermissionGroup = {
  area: TPermissionArea;
  levels: readonly TPermissionLevelRow[];
  tasks: readonly TPermission[];
};

export const PERMISSION_AREA_LABEL: Record<TPermissionArea, string> = {
  sales: "Sales",
  trips: "Deliveries and trips",
  inventory: "Inventory and purchasing",
  expenses: "Expenses",
  receivables: "Receivables and payments",
  reports: "Reports",
  receipts: "Receipts",
  payroll: "Payroll",
  staff: "Staff and settings",
};

export const PERMISSION_LABEL: Record<TPermission, string> = {
  "sales.view": "View sales and cash sessions",
  "sales.manage": "Approve voids",
  "sales.counter": "Run the counter (drawer, walk-in sales, container returns, voids and waiver requests)",
  "sales.customers_view": "View customers",
  "sales.customers_manage": "Manage customers (add, edit, approve, credit, deposit waivers, prices, riders)",
  "trips.view": "View trips and deliveries",
  "trips.manage": "Reconcile trips and resolve sync conflicts",
  "trips.dispatch": "Load out, receive and reconcile trips",
  "trips.drive": "Deliver as a rider",
  "inventory.view": "View products, stock, containers, maintenance, water quality, suppliers and purchase orders",
  "inventory.manage": "Manage products, stock, suppliers and purchase orders",
  "inventory.stock": "Count containers and record stock at the station",
  "inventory.logs": "Log meter and water readings",
  "expenses.view": "View expenses",
  "expenses.manage": "Add, edit and delete expenses",
  "expenses.record": "Pay expenses from the drawer",
  "receivables.view": "View receivables, payments, deposits and statements",
  "receivables.manage": "Record receivable payments and credit adjustments",
  "receivables.collect": "Collect customer payments",
  "reports.view": "View the dashboard, digest and reports",
  "receipts.view": "View receipts",
  "receipts.manage": "Add, scan, edit and delete receipts and their options",
  "payroll.view": "View pay runs, loans and absences",
  "payroll.manage": "Run payroll, pay plans, absences and loans",
  "staff.view": "View employees and roles",
  "staff.manage": "Add and edit employees, reset passwords",
  "staff.roles": "Manage roles and employee permissions",
  "staff.settings": "View and change business settings",
};

export const PERMISSION_GROUPS: readonly TPermissionGroup[] = [
  {
    area: "sales",
    levels: [
      { label: "Sales and cash sessions", view: "sales.view", manage: "sales.manage" },
      { label: "Customers", view: "sales.customers_view", manage: "sales.customers_manage" },
    ],
    tasks: ["sales.counter"],
  },
  {
    area: "trips",
    levels: [{ view: "trips.view", manage: "trips.manage" }],
    tasks: ["trips.dispatch", "trips.drive"],
  },
  {
    area: "inventory",
    levels: [{ view: "inventory.view", manage: "inventory.manage" }],
    tasks: ["inventory.stock", "inventory.logs"],
  },
  {
    area: "expenses",
    levels: [{ view: "expenses.view", manage: "expenses.manage" }],
    tasks: ["expenses.record"],
  },
  {
    area: "receivables",
    levels: [{ view: "receivables.view", manage: "receivables.manage" }],
    tasks: ["receivables.collect"],
  },
  {
    area: "reports",
    levels: [{ view: "reports.view" }],
    tasks: [],
  },
  {
    area: "receipts",
    levels: [{ view: "receipts.view", manage: "receipts.manage" }],
    tasks: [],
  },
  {
    area: "payroll",
    levels: [{ view: "payroll.view", manage: "payroll.manage" }],
    tasks: [],
  },
  {
    area: "staff",
    levels: [{ label: "Employees", view: "staff.view", manage: "staff.manage" }],
    tasks: ["staff.roles", "staff.settings"],
  },
];
