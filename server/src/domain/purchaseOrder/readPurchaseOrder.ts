import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { purchaseOrderNotFound } from "../../lib/errors/purchaseOrderNotFound.ts";
import { purchaseOrderLines } from "./purchaseOrderLines.ts";
import { purchaseReceipts } from "./purchaseReceipts.ts";
import { selectPurchaseOrders } from "./selectPurchaseOrders.ts";
import { toPurchaseOrder } from "./toPurchaseOrder.ts";

export const readPurchaseOrder = async (trx: Transaction<TDatabase>, id: string | null) => {
  const row = await selectPurchaseOrders(trx)
    .select((eb) => [purchaseOrderLines(eb.ref("po.id")).as("lines"), purchaseReceipts(eb.ref("po.id")).as("receipts")])
    .where("po.id", "=", id)
    .executeTakeFirst();

  if (!row) {
    throw purchaseOrderNotFound(id);
  }

  return toPurchaseOrder(row);
};
