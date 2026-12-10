import { z } from "zod";
import { idSchema, isoDateSchema, isoDateTimeSchema, moneySchema, pageQuerySchema } from "./common.ts";

export const purchaseOrderStatusSchema = z.enum(["draft", "ordered", "partly_received", "received", "cancelled"]);

export const purchaseOrderLineSchema = z.object({
  id: idSchema,
  position: z.number().int(),
  productId: idSchema.nullable(),
  consumableId: idSchema.nullable(),
  itemName: z.string(),
  unit: z.string(),
  isStocked: z.boolean(),
  qty: z.number(),
  unitCost: moneySchema,
  lineTotal: moneySchema,
  receivedQty: z.number(),
  remainingQty: z.number(),
});

export const purchaseReceiptLineSchema = z.object({
  id: idSchema,
  purchaseOrderLineId: idSchema,
  itemName: z.string(),
  qty: z.number(),
  unitCost: moneySchema,
  total: moneySchema,
});

export const purchaseReceiptSchema = z.object({
  id: idSchema,
  receivedBy: idSchema,
  receivedByName: z.string(),
  notes: z.string().nullable(),
  lines: z.array(purchaseReceiptLineSchema),
  createdAt: isoDateTimeSchema,
});

export const purchaseOrderSchema = z.object({
  id: idSchema,
  number: z.string(),
  supplierId: idSchema,
  supplierName: z.string(),
  status: purchaseOrderStatusSchema,
  expectedOn: isoDateSchema.nullable(),
  notes: z.string().nullable(),
  orderedAt: isoDateTimeSchema.nullable(),
  closedAt: isoDateTimeSchema.nullable(),
  createdBy: idSchema,
  createdByName: z.string(),
  lineCount: z.number().int(),
  total: moneySchema,
  receivedTotal: moneySchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const purchaseOrderDetailSchema = purchaseOrderSchema.extend({
  lines: z.array(purchaseOrderLineSchema),
  receipts: z.array(purchaseReceiptSchema),
});

export const purchaseOrderLineInputSchema = z
  .object({
    productId: idSchema.optional(),
    consumableId: idSchema.optional(),
    qty: z.number().min(0.001).max(9999999.999),
    unitCost: moneySchema,
  })
  .refine((line) => (line.productId == null) !== (line.consumableId == null));

export const purchaseOrderCreateSchema = z.object({
  supplierId: idSchema,
  expectedOn: isoDateSchema.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  lines: z.array(purchaseOrderLineInputSchema).min(1).max(100),
});

export const purchaseOrderUpdateSchema = purchaseOrderCreateSchema.partial();

export const purchaseReceiveBodySchema = z.object({
  notes: z.string().trim().max(500).nullable().optional(),
  lines: z
    .array(z.object({ lineId: idSchema, qty: z.number().min(0.001).max(9999999.999), unitCost: moneySchema.optional() }))
    .min(1)
    .max(100),
});

export const purchaseOrderListQuerySchema = pageQuerySchema.extend({
  status: purchaseOrderStatusSchema.optional(),
  supplierId: idSchema.optional(),
});

export type TPurchaseOrderStatus = z.infer<typeof purchaseOrderStatusSchema>;
export type TPurchaseOrderLine = z.infer<typeof purchaseOrderLineSchema>;
export type TPurchaseReceiptLine = z.infer<typeof purchaseReceiptLineSchema>;
export type TPurchaseReceipt = z.infer<typeof purchaseReceiptSchema>;
export type TPurchaseOrder = z.infer<typeof purchaseOrderSchema>;
export type TPurchaseOrderDetail = z.infer<typeof purchaseOrderDetailSchema>;
export type TPurchaseOrderLineInput = z.infer<typeof purchaseOrderLineInputSchema>;
export type TPurchaseOrderCreate = z.infer<typeof purchaseOrderCreateSchema>;
export type TPurchaseOrderUpdate = z.infer<typeof purchaseOrderUpdateSchema>;
export type TPurchaseReceiveBody = z.infer<typeof purchaseReceiveBodySchema>;
export type TPurchaseOrderListQuery = z.infer<typeof purchaseOrderListQuerySchema>;
