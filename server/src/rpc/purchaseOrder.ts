import { lookupIdSchema } from "@wrs/contract/rpc/args";
import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { createPurchaseOrder } from "../domain/purchaseOrder/createPurchaseOrder.ts";
import { listPurchaseOrders } from "../domain/purchaseOrder/listPurchaseOrders.ts";
import { readPurchaseOrder } from "../domain/purchaseOrder/readPurchaseOrder.ts";
import { updatePurchaseOrder } from "../domain/purchaseOrder/updatePurchaseOrder.ts";
import { toBodyReader } from "../lib/validation/toBodyReader.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const createArgs = z.strictObject({ body: z.unknown().optional() });
const updateArgs = createArgs.extend({ id: lookupIdSchema });

export const purchaseOrderRpc = {
  list_purchase_orders: defineRpc(rpcContract.list_purchase_orders, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listPurchaseOrders,
  }),
  get_purchase_order: defineRpc(rpcContract.get_purchase_order, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: ({ trx }, { id }) => readPurchaseOrder(trx, id),
  }),
  create_purchase_order: defineRpc(
    { args: createArgs, result: rpcContract.create_purchase_order.result },
    {
      access: { kind: "anyOf", permissions: ["inventory.manage"] },
      handle: (ctx, raw) => createPurchaseOrder(ctx, { readBody: toBodyReader(raw) }),
    }
  ),
  update_purchase_order: defineRpc(
    { args: updateArgs, result: rpcContract.update_purchase_order.result },
    {
      access: { kind: "anyOf", permissions: ["inventory.manage"] },
      handle: (ctx, raw) => updatePurchaseOrder(ctx, { id: raw.id, readBody: toBodyReader(raw) }),
    }
  ),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
