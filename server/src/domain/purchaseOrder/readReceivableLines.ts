import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { receivedQty } from "./receivedQty.ts";

export const readReceivableLines = async (trx: Transaction<TDatabase>, purchaseOrderId: string) => {
  const lines = await trx
    .selectFrom("purchase_order_lines as l")
    .leftJoin("products as p", "p.id", "l.product_id")
    .select((eb) => [
      "l.id",
      "l.consumable_id as consumableId",
      "p.container_type as containerType",
      "l.unit_cost as unitCost",
      eb("l.qty", "-", receivedQty(eb.ref("l.id"))).as("remainingQty"),
    ])
    .where("l.purchase_order_id", "=", purchaseOrderId)
    .orderBy("l.position")
    .execute();

  return lines;
};
