import { z } from "zod";
import { pageOf } from "../common.ts";
import {
  purchaseOrderCreateSchema,
  purchaseOrderDetailSchema,
  purchaseOrderListQuerySchema,
  purchaseOrderSchema,
  purchaseOrderUpdateSchema,
  purchaseReceiveBodySchema,
} from "../purchaseOrder.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

const lookup = { args: z.strictObject({ id: lookupIdSchema }), result: purchaseOrderDetailSchema };

export const purchaseOrderRpc = {
  list_purchase_orders: { args: queryArgs(purchaseOrderListQuerySchema), result: pageOf(purchaseOrderSchema) },
  get_purchase_order: lookup,
  create_purchase_order: { args: z.strictObject({ body: purchaseOrderCreateSchema }), result: purchaseOrderDetailSchema },
  update_purchase_order: {
    args: z.strictObject({ id: lookupIdSchema, body: purchaseOrderUpdateSchema }),
    result: purchaseOrderDetailSchema,
  },
  send_purchase_order: lookup,
  cancel_purchase_order: lookup,
  close_purchase_order: lookup,
  receive_purchase_order: {
    args: z.strictObject({ id: lookupIdSchema, body: purchaseReceiveBodySchema }),
    result: purchaseOrderDetailSchema,
  },
};
