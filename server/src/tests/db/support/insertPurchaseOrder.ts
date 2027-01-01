import { randomUUID } from "node:crypto";
import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertPurchaseOrderOptions = {
  db: Kysely<TDatabase>;
  id: string;
  supplierId: string;
  createdBy: string;
  status?: TPurchaseOrderStatus;
  lines?: readonly { id?: string; productId?: string; consumableId?: string; qty: number; unitCost: number }[];
};

export const insertPurchaseOrder = async ({ db, id, supplierId, createdBy, status, lines = [] }: TInsertPurchaseOrderOptions) => {
  await db
    .insertInto("purchase_orders")
    .values({ id, supplier_id: supplierId, status, created_by: createdBy, created_at: CREATED_AT, updated_at: CREATED_AT })
    .execute();

  if (lines.length === 0) {
    return;
  }

  await db
    .insertInto("purchase_order_lines")
    .values(
      lines.map((line, index) => ({
        id: line.id ?? randomUUID(),
        purchase_order_id: id,
        position: index + 1,
        product_id: line.productId,
        consumable_id: line.consumableId,
        qty: line.qty,
        unit_cost: line.unitCost,
        created_at: CREATED_AT,
        updated_at: CREATED_AT,
      }))
    )
    .execute();
};
