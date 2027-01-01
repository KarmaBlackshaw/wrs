import type { TCtx } from "../../lib/context/makeCtx.ts";
import { purchaseOrderInvalidStatus } from "../../lib/errors/purchaseOrderInvalidStatus.ts";
import { assertActiveSupplier } from "./assertActiveSupplier.ts";
import { lockPurchaseOrder } from "./lockPurchaseOrder.ts";
import { readPurchaseOrder } from "./readPurchaseOrder.ts";

export const sendPurchaseOrder = async ({ trx, now }: TCtx, { id }: { id: string | null }) => {
  const order = await lockPurchaseOrder(trx, id);

  if (order.status !== "draft") {
    throw purchaseOrderInvalidStatus({ message: "Only a draft purchase order can be sent.", status: order.status });
  }

  await assertActiveSupplier(trx, order.supplierId);

  await trx.updateTable("purchase_orders").set({ status: "ordered", ordered_at: now }).where("id", "=", order.id).execute();

  return readPurchaseOrder(trx, order.id);
};
