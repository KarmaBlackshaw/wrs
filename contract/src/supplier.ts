import { z } from "zod";
import { idSchema, isoDateTimeSchema, pageQuerySchema } from "./common.ts";

export const supplierSchema = z.object({
  id: idSchema,
  name: z.string(),
  contactName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  terms: z.string().nullable(),
  active: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const supplierOptionSchema = z.object({ id: idSchema, name: z.string() });

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(1).max(255),
  contactName: z.string().trim().max(255).nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  email: z.string().trim().max(255).nullable().optional(),
  terms: z.string().trim().max(255).nullable().optional(),
  active: z.boolean().optional(),
});

export const supplierUpdateSchema = supplierCreateSchema.partial();

export const supplierListQuerySchema = pageQuerySchema.extend({ includeInactive: z.enum(["yes", "no"]).optional() });

export type TSupplier = z.infer<typeof supplierSchema>;
export type TSupplierOption = z.infer<typeof supplierOptionSchema>;
export type TSupplierCreate = z.infer<typeof supplierCreateSchema>;
export type TSupplierUpdate = z.infer<typeof supplierUpdateSchema>;
export type TSupplierListQuery = z.infer<typeof supplierListQuerySchema>;
