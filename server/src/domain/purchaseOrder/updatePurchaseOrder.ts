import { purchaseOrderUpdateSchema, rawPurchaseLinesSchema } from "@wrs/contract/purchaseOrder";
import { z } from "zod";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { purchaseOrderInvalidStatus } from "../../lib/errors/purchaseOrderInvalidStatus.ts";
import { emptyToNull } from "../../lib/strings/emptyToNull.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { assertActiveSupplier } from "./assertActiveSupplier.ts";
import { insertPurchaseLines } from "./insertPurchaseLines.ts";
import { lockPurchaseOrder } from "./lockPurchaseOrder.ts";
import { readPurchaseLines } from "./readPurchaseLines.ts";
import { readPurchaseOrder } from "./readPurchaseOrder.ts";

const anyBodySchema = z.looseObject({});
const supplierSchema = purchaseOrderUpdateSchema.pick({ supplierId: true });
const detailsSchema = purchaseOrderUpdateSchema.pick({ expectedOn: true, notes: true });
const linesSchema = z.object({ lines: rawPurchaseLinesSchema.optional() });

export const updatePurchaseOrder = async (ctx: TCtx, { id, readBody }: { id: string | null; readBody: TReadBody }) => {
  const { trx } = ctx;

  readBody(anyBodySchema);

  const order = await lockPurchaseOrder(trx, id);

  if (order.status !== "draft") {
    throw purchaseOrderInvalidStatus({ message: "Only a draft purchase order can be edited.", status: order.status });
  }

  const { supplierId } = readBody(supplierSchema);

  if (supplierId !== undefined && supplierId.toLowerCase() !== order.supplierId) {
    await assertActiveSupplier(trx, supplierId);
  }

  const { expectedOn, notes } = readBody(detailsSchema);
  const { lines: rawLines } = readBody(linesSchema);

  if (rawLines !== undefined) {
    const lines = await readPurchaseLines(trx, rawLines);

    await trx.deleteFrom("purchase_order_lines").where("purchase_order_id", "=", order.id).execute();
    await insertPurchaseLines(ctx, { purchaseOrderId: order.id, lines });
  }

  await trx
    .updateTable("purchase_orders")
    .set({ supplier_id: supplierId ?? order.supplierId, expected_on: expectedOn, notes: emptyToNull(notes) })
    .where("id", "=", order.id)
    .execute();

  return readPurchaseOrder(trx, order.id);
};
