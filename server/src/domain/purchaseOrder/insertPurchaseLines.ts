import { randomUUID } from "node:crypto";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import type { readPurchaseLines } from "./readPurchaseLines.ts";

type TInsertLinesOptions = { purchaseOrderId: string; lines: Awaited<ReturnType<typeof readPurchaseLines>> };

export const insertPurchaseLines = async ({ trx, now }: Pick<TCtx, "trx" | "now">, { purchaseOrderId, lines }: TInsertLinesOptions) => {
  await trx
    .insertInto("purchase_order_lines")
    .values(
      lines.map(({ productId, consumableId, qty, unitCost }, index) => ({
        id: randomUUID(),
        created_at: now,
        purchase_order_id: purchaseOrderId,
        position: index + 1,
        product_id: productId,
        consumable_id: consumableId,
        qty,
        unit_cost: unitCost,
      }))
    )
    .execute();
};
