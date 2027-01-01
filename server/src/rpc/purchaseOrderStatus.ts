import { lookupIdSchema } from "@wrs/contract/rpc/args";
import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { cancelPurchaseOrder } from "../domain/purchaseOrder/cancelPurchaseOrder.ts";
import { closePurchaseOrder } from "../domain/purchaseOrder/closePurchaseOrder.ts";
import { receivePurchaseOrder } from "../domain/purchaseOrder/receivePurchaseOrder.ts";
import { sendPurchaseOrder } from "../domain/purchaseOrder/sendPurchaseOrder.ts";
import { toBodyReader } from "../lib/validation/toBodyReader.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const receiveArgs = z.strictObject({ id: lookupIdSchema, body: z.unknown().optional() });

export const purchaseOrderStatusRpc = {
  send_purchase_order: defineRpc(rpcContract.send_purchase_order, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: sendPurchaseOrder,
  }),
  cancel_purchase_order: defineRpc(rpcContract.cancel_purchase_order, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: cancelPurchaseOrder,
  }),
  close_purchase_order: defineRpc(rpcContract.close_purchase_order, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: closePurchaseOrder,
  }),
  receive_purchase_order: defineRpc(
    { args: receiveArgs, result: rpcContract.receive_purchase_order.result },
    {
      access: { kind: "anyOf", permissions: ["inventory.manage"] },
      handle: (ctx, raw) => receivePurchaseOrder(ctx, { id: raw.id, readBody: toBodyReader(raw) }),
    }
  ),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
