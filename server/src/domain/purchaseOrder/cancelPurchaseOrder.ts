import type { TCtx } from "../../lib/context/makeCtx.ts";
import { purchaseOrderInvalidStatus } from "../../lib/errors/purchaseOrderInvalidStatus.ts";
import { lockPurchaseOrder } from "./lockPurchaseOrder.ts";
import { readPurchaseOrder } from "./readPurchaseOrder.ts";

export const cancelPurchaseOrder = async ({ trx, now }: TCtx, { id }: { id: string | null }) => {
  const order = await lockPurchaseOrder(trx, id);

  if (order.status !== "draft" && order.status !== "ordered") {
    throw purchaseOrderInvalidStatus({ message: "Only a draft or ordered purchase order can be cancelled.", status: order.status });
  }

  await trx.updateTable("purchase_orders").set({ status: "cancelled", closed_at: now }).where("id", "=", order.id).execute();

  return readPurchaseOrder(trx, order.id);
};
