import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";
import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toPurchaseOrderId } from "./toPurchaseOrderId.ts";
import { toSupplierId } from "./toSupplierId.ts";

type TPurchaseOrderSetup = {
  n: number;
  number?: number;
  supplier?: number;
  status?: TPurchaseOrderStatus;
  expectedOn?: string;
  notes?: string;
  createdBy?: string;
  orderedAt?: string;
  closedAt?: string;
  createdAt?: string;
};

const toSqlText = (value?: string) => (value === undefined ? "null" : `'${value}'`);

export const toPurchaseOrderStatement = ({
  n,
  number = 100 + n,
  supplier = 1,
  status = "draft",
  expectedOn,
  notes,
  createdBy = OWNER_ID,
  orderedAt,
  closedAt,
  createdAt = SETUP_TIME,
}: TPurchaseOrderSetup) =>
  `insert into public.purchase_orders (id, created_at, updated_at, number, supplier_id, status, expected_on, notes, created_by, ordered_at, closed_at)
    overriding system value
    values ('${toPurchaseOrderId(n)}', '${createdAt}', '${createdAt}', ${number}, '${toSupplierId(supplier)}', '${status}', ${toSqlText(expectedOn)},
      ${toSqlText(notes)}, '${createdBy}', ${toSqlText(orderedAt)}, ${toSqlText(closedAt)})`;
