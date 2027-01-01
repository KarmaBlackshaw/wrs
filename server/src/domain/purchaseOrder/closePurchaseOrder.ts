import type { TCtx } from "../../lib/context/makeCtx.ts";
import { purchaseOrderInvalidStatus } from "../../lib/errors/purchaseOrderInvalidStatus.ts";
import { lockPurchaseOrder } from "./lockPurchaseOrder.ts";
import { readPurchaseOrder } from "./readPurchaseOrder.ts";

export const closePurchaseOrder = async ({ trx, now }: TCtx, { id }: { id: string | null }) => {
  const order = await lockPurchaseOrder(trx, id);

  if (order.status !== "partly_received") {
    throw purchaseOrderInvalidStatus({ message: "Only a partly received purchase order can be closed.", status: order.status });
  }

  await trx.updateTable("purchase_orders").set({ status: "received", closed_at: now }).where("id", "=", order.id).execute();

  return readPurchaseOrder(trx, order.id);
};
