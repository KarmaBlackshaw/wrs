import { z } from "zod";
import { idSchema, isoDateTimeSchema } from "./common.ts";
import { MONEY_MAX } from "./rules/moneyLimits.ts";

const amountSchema = z.number().int().min(0).max(MONEY_MAX);
const quantitySchema = z.number().int().min(1).max(MONEY_MAX);

const effectiveFromSchema = isoDateTimeSchema.max(149);

export const customerTypeSchema = z.enum(["retail", "wholesale"]);

export const priceTierSchema = z.object({
  id: idSchema,
  productId: idSchema,
  customerType: customerTypeSchema.nullable(),
  minQty: quantitySchema,
  amount: amountSchema,
  effectiveFrom: isoDateTimeSchema,
});

export const priceTierSetSchema = z
  .object({
    customerType: customerTypeSchema.nullable().optional(),
    minQty: quantitySchema,
    amount: amountSchema,
    effectiveFrom: effectiveFromSchema.optional(),
  })
  .refine(({ customerType, minQty }) => customerType != null || minQty >= 2, { path: ["minQty"] });

export const priceTierRemoveSchema = z.object({
  customerType: customerTypeSchema.nullable().optional(),
  minQty: quantitySchema,
  effectiveFrom: effectiveFromSchema.optional(),
});

export const customerPriceSchema = z.object({
  customerId: idSchema,
  productId: idSchema,
  productName: z.string(),
  amount: amountSchema,
  effectiveFrom: isoDateTimeSchema,
});

export const customerPricingSchema = z.object({
  customerType: customerTypeSchema,
  prices: z.array(customerPriceSchema),
});

export const customerTypeSetSchema = z.object({ customerType: customerTypeSchema });

export const customerTypeResultSchema = z.object({ customerId: idSchema, customerType: customerTypeSchema });

export const customerPriceSetSchema = z.object({
  productId: idSchema,
  amount: amountSchema,
  effectiveFrom: effectiveFromSchema.optional(),
});

export const customerPriceRemoveSchema = z.object({ productId: idSchema, effectiveFrom: effectiveFromSchema.optional() });

export const customerPriceRemovedSchema = z.object({ customerId: idSchema, productId: idSchema });

export const priceTierRemovedSchema = z.object({
  productId: idSchema,
  customerType: customerTypeSchema.nullable(),
  minQty: quantitySchema,
});

export const pricingSnapshotSchema = z.object({
  tiers: z.array(priceTierSchema),
  customerPrices: z.array(z.object({ customerId: idSchema, productId: idSchema, amount: amountSchema, effectiveFrom: isoDateTimeSchema })),
  customerTypes: z.record(idSchema, customerTypeSchema),
});

export type TCustomerType = z.infer<typeof customerTypeSchema>;
export type TPriceTier = z.infer<typeof priceTierSchema>;
export type TPriceTierSet = z.infer<typeof priceTierSetSchema>;
export type TPriceTierRemove = z.infer<typeof priceTierRemoveSchema>;
export type TPriceTierRemoved = z.infer<typeof priceTierRemovedSchema>;
export type TCustomerPrice = z.infer<typeof customerPriceSchema>;
export type TCustomerPricing = z.infer<typeof customerPricingSchema>;
export type TCustomerTypeSet = z.infer<typeof customerTypeSetSchema>;
export type TCustomerTypeResult = z.infer<typeof customerTypeResultSchema>;
export type TCustomerPriceSet = z.infer<typeof customerPriceSetSchema>;
export type TCustomerPriceRemove = z.infer<typeof customerPriceRemoveSchema>;
export type TCustomerPriceRemoved = z.infer<typeof customerPriceRemovedSchema>;
export type TPricingSnapshot = z.infer<typeof pricingSnapshotSchema>;
