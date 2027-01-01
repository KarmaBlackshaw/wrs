import { randomUUID } from "node:crypto";
import { purchaseReceiveBodySchema, rawPurchaseLinesSchema } from "@wrs/contract/purchaseOrder";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { purchaseOrderInvalidStatus } from "../../lib/errors/purchaseOrderInvalidStatus.ts";
import { emptyToNull } from "../../lib/strings/emptyToNull.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { insertMovement } from "../container/insertMovement.ts";
import { lockContainerType } from "../containerType/lockContainerType.ts";
import { addStockEntry } from "../stock/addStockEntry.ts";
import { lockPurchaseOrder } from "./lockPurchaseOrder.ts";
import { purchaseOrderNumber } from "./purchaseOrderNumber.ts";
import { readPurchaseOrder } from "./readPurchaseOrder.ts";
import { readReceivableLines } from "./readReceivableLines.ts";
import { receivedQty } from "./receivedQty.ts";
import { toReceivedLines } from "./toReceivedLines.ts";

const bodySchema = purchaseReceiveBodySchema.extend({ lines: rawPurchaseLinesSchema });

export const receivePurchaseOrder = async (ctx: TCtx, { id, readBody }: { id: string | null; readBody: TReadBody }) => {
  const { trx, actor, now } = ctx;
  const { notes, lines: rawLines } = readBody(bodySchema);
  const order = await lockPurchaseOrder(trx, id);

  if (order.status !== "ordered" && order.status !== "partly_received") {
    throw purchaseOrderInvalidStatus({ message: "Only an ordered purchase order can be received.", status: order.status });
  }

  const orderLines = await readReceivableLines(trx, order.id);
  const receivedLines = toReceivedLines({ rawLines, orderLines }).map((received) => ({ ...received, receiptLineId: randomUUID() }));
  const containerTypes = [...new Set(receivedLines.flatMap(({ line }) => line.containerType ?? []))].toSorted();

  for (const containerType of containerTypes) {
    await lockContainerType(trx, containerType);
  }

  const receiptId = randomUUID();

  await trx
    .insertInto("purchase_receipts")
    .values({ id: receiptId, created_at: now, purchase_order_id: order.id, received_by: actor.id, notes: emptyToNull(notes) })
    .execute();

  await trx
    .insertInto("purchase_receipt_lines")
    .values(
      receivedLines.map(({ receiptLineId, line, qty, unitCost }) => ({
        id: receiptLineId,
        created_at: now,
        purchase_receipt_id: receiptId,
        purchase_order_line_id: line.id,
        qty,
        unit_cost: unitCost,
      }))
    )
    .execute();

  const { number } = await trx.selectNoFrom((eb) => purchaseOrderNumber(eb.val(order.number)).as("number")).executeTakeFirstOrThrow();
  const reason = `Received ${number}`;

  for (const { receiptLineId, line, qty } of receivedLines) {
    if (line.consumableId !== null) {
      await addStockEntry(ctx, { consumableId: line.consumableId, kind: "restock", qty, reason, refType: "purchase_receipt_line", refId: receiptLineId });
    } else if (line.containerType !== null) {
      await insertMovement(ctx, {
        type: "purchased",
        containerType: line.containerType,
        qty,
        isFull: false,
        from: "external",
        to: "station",
        refType: "purchase_receipt",
        refId: receiptId,
        reason,
      });
    }
  }

  const openLine = await trx
    .selectFrom("purchase_order_lines as l")
    .select("l.id")
    .where("l.purchase_order_id", "=", order.id)
    .where((eb) => eb("l.qty", ">", receivedQty(eb.ref("l.id"))))
    .limit(1)
    .executeTakeFirst();

  await trx
    .updateTable("purchase_orders")
    .set(openLine ? { status: "partly_received", closed_at: null } : { status: "received", closed_at: now })
    .where("id", "=", order.id)
    .execute();

  return readPurchaseOrder(trx, order.id);
};
