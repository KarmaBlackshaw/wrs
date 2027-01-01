import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { purchaseOrderNotFound } from "../../lib/errors/purchaseOrderNotFound.ts";

export const lockPurchaseOrder = async (trx: Transaction<TDatabase>, id: string | null) => {
  const order = await trx
    .selectFrom("purchase_orders")
    .select(["id", "number", "status", "supplier_id as supplierId"])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();

  if (!order) {
    throw purchaseOrderNotFound(id);
  }

  return order;
};
