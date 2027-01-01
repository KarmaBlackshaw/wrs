import { randomUUID } from "node:crypto";
import { purchaseOrderCreateSchema, rawPurchaseLinesSchema } from "@wrs/contract/purchaseOrder";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { emptyToNull } from "../../lib/strings/emptyToNull.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { assertActiveSupplier } from "./assertActiveSupplier.ts";
import { insertPurchaseLines } from "./insertPurchaseLines.ts";
import { readPurchaseLines } from "./readPurchaseLines.ts";
import { readPurchaseOrder } from "./readPurchaseOrder.ts";

const bodySchema = purchaseOrderCreateSchema.extend({ lines: rawPurchaseLinesSchema });

export const createPurchaseOrder = async (ctx: TCtx, { readBody }: { readBody: TReadBody }) => {
  const { trx, actor, now } = ctx;
  const { supplierId, expectedOn, notes, lines: rawLines } = readBody(bodySchema);
  const lines = await readPurchaseLines(trx, rawLines);

  await assertActiveSupplier(trx, supplierId);

  const id = randomUUID();

  await trx
    .insertInto("purchase_orders")
    .values({ id, created_at: now, supplier_id: supplierId, expected_on: expectedOn, notes: emptyToNull(notes), created_by: actor.id })
    .execute();

  await insertPurchaseLines(ctx, { purchaseOrderId: id, lines });

  return readPurchaseOrder(trx, id);
};
