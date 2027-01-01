import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { lineTotal } from "./lineTotal.ts";
import { purchaseOrderNumber } from "./purchaseOrderNumber.ts";

export const selectPurchaseOrders = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("purchase_orders as po")
    .innerJoin("suppliers as s", "s.id", "po.supplier_id")
    .innerJoin("employees as e", "e.id", "po.created_by")
    .select((eb) => [
      "po.id",
      purchaseOrderNumber(eb.ref("po.number")).as("number"),
      "po.supplier_id as supplierId",
      "s.name as supplierName",
      "po.status",
      "po.expected_on as expectedOn",
      "po.notes",
      "po.ordered_at as orderedAt",
      "po.closed_at as closedAt",
      "po.created_by as createdBy",
      "e.first_name as firstName",
      "e.last_name as lastName",
      eb
        .selectFrom("purchase_order_lines as l")
        .select((inner) => inner.fn.countAll<number>().as("count"))
        .whereRef("l.purchase_order_id", "=", "po.id")
        .$asScalar()
        .$notNull()
        .as("lineCount"),
      eb
        .selectFrom("purchase_order_lines as l")
        .select((inner) => sql<number>`coalesce(sum(${lineTotal(inner.ref("l.qty"), inner.ref("l.unit_cost"))}), 0)::float8`.as("total"))
        .whereRef("l.purchase_order_id", "=", "po.id")
        .$asScalar()
        .$notNull()
        .as("total"),
      eb
        .selectFrom("purchase_receipt_lines as rl")
        .innerJoin("purchase_receipts as r", "r.id", "rl.purchase_receipt_id")
        .select((inner) => sql<number>`coalesce(sum(${lineTotal(inner.ref("rl.qty"), inner.ref("rl.unit_cost"))}), 0)::float8`.as("total"))
        .whereRef("r.purchase_order_id", "=", "po.id")
        .$asScalar()
        .$notNull()
        .as("receivedTotal"),
      "po.created_at as createdAt",
      "po.updated_at as updatedAt",
    ]);
