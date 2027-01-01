import { expressionBuilder, sql, type Expression } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { lineTotal } from "./lineTotal.ts";

export const purchaseReceipts = (purchaseOrderId: Expression<string>) =>
  jsonArrayFrom(
    expressionBuilder<TDatabase, never>()
      .selectFrom("purchase_receipts as r")
      .innerJoin("employees as e", "e.id", "r.received_by")
      .select((eb) => [
        "r.id",
        "r.received_by as receivedBy",
        sql<string>`e.first_name || ' ' || e.last_name`.as("receivedByName"),
        "r.notes",
        jsonArrayFrom(
          eb
            .selectFrom("purchase_receipt_lines as rl")
            .innerJoin("purchase_order_lines as l", "l.id", "rl.purchase_order_line_id")
            .leftJoin("products as p", "p.id", "l.product_id")
            .leftJoin("consumables as c", "c.id", "l.consumable_id")
            .select((inner) => [
              "rl.id",
              "rl.purchase_order_line_id as purchaseOrderLineId",
              inner.fn.coalesce("p.name", "c.name").$notNull().as("itemName"),
              "rl.qty",
              "rl.unit_cost as unitCost",
              lineTotal(inner.ref("rl.qty"), inner.ref("rl.unit_cost")).as("total"),
            ])
            .whereRef("rl.purchase_receipt_id", "=", "r.id")
            .orderBy("l.position")
        ).as("lines"),
        isoText(eb.ref("r.created_at")).as("createdAt"),
      ])
      .where("r.purchase_order_id", "=", purchaseOrderId)
      .orderBy("r.created_at", "desc")
      .orderBy("r.id", "desc")
  );
