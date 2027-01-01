import { z } from "zod";
import { idSchema, isoDateTimeSchema, pageQuerySchema, trimmedTextSchema } from "./common.ts";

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

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+$/;

export const supplierCreateSchema = z.object({
  name: trimmedTextSchema({ min: 1, max: 255 }),
  contactName: trimmedTextSchema({ max: 255 }).nullable().optional(),
  phone: trimmedTextSchema({ max: 32 }).nullable().optional(),
  email: trimmedTextSchema({ max: 255 })
    .refine((email) => email === "" || EMAIL_PATTERN.test(email))
    .nullable()
    .optional(),
  terms: trimmedTextSchema({ max: 255 }).nullable().optional(),
  active: z.boolean().optional(),
});

export const supplierUpdateSchema = supplierCreateSchema.partial();

const { q: searchSchema, ...pagingShape } = pageQuerySchema.shape;

export const supplierListQuerySchema = z.object({ ...pagingShape, includeInactive: z.enum(["yes", "no"]).optional(), q: searchSchema });

export type TSupplier = z.infer<typeof supplierSchema>;
export type TSupplierOption = z.infer<typeof supplierOptionSchema>;
export type TSupplierCreate = z.infer<typeof supplierCreateSchema>;
export type TSupplierUpdate = z.infer<typeof supplierUpdateSchema>;
export type TSupplierListQuery = z.infer<typeof supplierListQuerySchema>;
