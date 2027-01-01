import type { TAttachmentRecordType } from "@wrs/contract/attachment";
import { OWNER_ID } from "../../constants/employees.ts";
import { WASHER_ROLE_ID } from "./roleIds.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TRecordOptions = { recordType: TAttachmentRecordType; id: string; ownerId?: string; deletedAt?: string };
type TRecordRow = { table: string; ownerColumn?: string; toColumns: (id: string) => Record<string, string> };

const RECORD_ROWS: Record<TAttachmentRecordType, TRecordRow> = {
  customer: {
    table: "customers",
    toColumns: (id) => ({ address: "'x'", first_name: "'x'", last_name: "'x'", phone: `'${id.slice(-12)}'` }),
  },
  delivery: {
    table: "deliveries",
    toColumns: (id) => ({ amount: "0", customer_id: `'${id}'`, payment_type: "'cash'", trip_id: `'${id}'` }),
  },
  payment: {
    table: "payments",
    ownerColumn: "collected_by",
    toColumns: (id) => ({ amount: "1", customer_id: `'${id}'`, source: "'owner'" }),
  },
  expense: {
    table: "expenses",
    ownerColumn: "paid_by",
    toColumns: (id) => ({ amount: "1", category_id: `'${id}'`, date: "'2026-01-01'", source: "'owner'" }),
  },
  consumable: {
    table: "consumables",
    toColumns: () => ({ kind: "'general'", name: "'x'", unit: "'pc'" }),
  },
  walk_in_sale: {
    table: "walk_in_sales",
    toColumns: (id) => ({ amount: "0", drawer_session_id: `'${id}'`, payment_type: "'cash'" }),
  },
  trip: {
    table: "trips",
    ownerColumn: "rider_id",
    toColumns: () => ({ created_by: `'${OWNER_ID}'`, loaded_at: `'${SETUP_TIME}'` }),
  },
  drawer_session: {
    table: "drawer_sessions",
    ownerColumn: "cashier_id",
    toColumns: () => ({ opened_at: `'${SETUP_TIME}'`, opening_cash: "0" }),
  },
  loan: {
    table: "loans",
    ownerColumn: "employee_id",
    toColumns: () => ({ type: "'advance'", principal: "1" }),
  },
  employee: {
    table: "employees",
    toColumns: (id) => ({
      first_name: "'x'",
      last_name: "'x'",
      hire_date: "'2026-01-01'",
      role_id: `'${WASHER_ROLE_ID}'`,
      username: `'record-${id.slice(-8)}'`,
    }),
  },
  purchase_order: {
    table: "purchase_orders",
    toColumns: (id) => ({ created_by: `'${OWNER_ID}'`, supplier_id: `'${id}'` }),
  },
  supplier: {
    table: "suppliers",
    toColumns: (id) => ({ name: `'supplier ${id.slice(-8)}'` }),
  },
  credit_adjustment: {
    table: "credit_adjustments",
    toColumns: (id) => ({ amount: "1", created_by: `'${OWNER_ID}'`, customer_id: `'${id}'`, reason: "'x'" }),
  },
};

export const toRecordStatements = ({ recordType, id, ownerId = OWNER_ID, deletedAt }: TRecordOptions) => {
  const { table, ownerColumn, toColumns } = RECORD_ROWS[recordType];

  if (deletedAt !== undefined && recordType !== "expense") {
    throw new Error(`${recordType} records have no deleted_at column`);
  }

  const columns = {
    id: `'${id}'`,
    created_at: `'${SETUP_TIME}'`,
    updated_at: `'${SETUP_TIME}'`,
    ...toColumns(id),
    ...(ownerColumn === undefined ? {} : { [ownerColumn]: `'${ownerId}'` }),
    ...(deletedAt === undefined ? {} : { deleted_at: `'${deletedAt}'`, deleted_by: `'${OWNER_ID}'` }),
  };

  return [`insert into public.${table} (${Object.keys(columns).join(", ")}) values (${Object.values(columns).join(", ")})`];
};
