import { z } from "zod";
import { idSchema, isoDateSchema, isoDateTimeSchema, moneySchema, pageOf, pageQuerySchema, trimmedTextSchema } from "./common.ts";

export const receiptScopeSchema = z.enum(["all", "personal", "business"]);

export const receiptTagSchema = z.object({
  id: idSchema,
  name: z.string(),
  receiptCount: z.number().int(),
});

export const receiptBusinessSchema = z.object({
  id: idSchema,
  name: z.string(),
  receiptCount: z.number().int(),
});

export const receiptSubcategorySchema = z.object({
  id: idSchema,
  name: z.string(),
  receiptCount: z.number().int(),
});

export const receiptCategorySchema = receiptSubcategorySchema.extend({
  children: z.array(receiptSubcategorySchema),
});

export const receiptOptionsSchema = z.object({
  businesses: z.array(receiptBusinessSchema),
  categories: z.array(receiptCategorySchema),
  tags: z.array(receiptTagSchema),
});

export const receiptSchema = z.object({
  id: idSchema,
  fileId: idSchema,
  businessId: idSchema.nullable(),
  businessName: z.string().nullable(),
  categoryId: idSchema.nullable(),
  categoryLabel: z.string().nullable(),
  tags: z.array(z.object({ id: idSchema, name: z.string() })),
  merchant: z.string(),
  date: isoDateSchema,
  total: moneySchema,
  tax: moneySchema,
  note: z.string().nullable(),
  createdBy: idSchema,
  createdByName: z.string(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

const nameSchema = z.string().trim().min(1);

export const receiptNameSchema = z.object({ name: nameSchema.max(100) });
export const receiptTagNameSchema = z.object({ name: nameSchema.max(50) });
export const receiptCategoryCreateSchema = receiptNameSchema.extend({ parentId: idSchema.optional() });

export const receiptDetailsSchema = z.object({
  merchant: trimmedTextSchema({ min: 1, max: 255 }),
  date: isoDateSchema.refine((date) => date >= "2000-01-01"),
  total: moneySchema.min(1),
  tax: moneySchema.min(0).nullable().optional(),
  note: trimmedTextSchema({ max: 1000 }).nullable().optional(),
  tagIds: z.array(idSchema).max(20).nullable().optional(),
});

const linksShape = { businessId: idSchema.nullable().optional(), categoryId: idSchema.nullable().optional() };

export const receiptCreateSchema = z
  .object({ fileId: idSchema, ...linksShape, ...receiptDetailsSchema.shape })
  .refine(({ tax, total }) => tax == null || tax <= total, { message: "Tax can't exceed the total", path: ["tax"] });

export const receiptUpdateSchema = z.object({ ...linksShape, ...receiptDetailsSchema.partial().shape });

const filterFields = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  q: trimmedTextSchema({ max: 100 }).optional(),
  scope: receiptScopeSchema.optional(),
  businessId: idSchema.optional(),
  categoryId: idSchema.optional(),
  tagId: idSchema.optional(),
});

const isRangeInOrder = ({ from, to }: { from?: string; to?: string }) => !from || !to || from <= to;

export const receiptFilterSchema = filterFields.refine(isRangeInOrder, { path: ["to"] });
export const receiptListQuerySchema = pageQuerySchema
  .omit({ q: true })
  .extend(filterFields.shape)
  .refine(isRangeInOrder, { path: ["to"] });

export const receiptPageSchema = pageOf(receiptSchema).extend({
  totals: z.object({ total: z.number().int(), tax: z.number().int() }),
});

export const receiptReportGroupSchema = z.object({
  label: z.string(),
  count: z.number().int(),
  total: z.number().int(),
});

export const receiptReportSchema = z.object({
  generatedAt: isoDateTimeSchema,
  filters: z.array(z.string()),
  totals: z.object({ count: z.number().int(), total: z.number().int(), tax: z.number().int() }),
  byCategory: z.array(receiptReportGroupSchema),
  byBusiness: z.array(receiptReportGroupSchema),
  items: z.array(receiptSchema),
});

export const receiptScanSchema = z.object({
  merchant: z.string().nullable(),
  date: isoDateSchema.nullable(),
  total: moneySchema.nullable(),
  tax: moneySchema.nullable(),
});

export type TReceiptScope = z.infer<typeof receiptScopeSchema>;
export type TReceiptTag = z.infer<typeof receiptTagSchema>;
export type TReceiptBusiness = z.infer<typeof receiptBusinessSchema>;
export type TReceiptSubcategory = z.infer<typeof receiptSubcategorySchema>;
export type TReceiptCategory = z.infer<typeof receiptCategorySchema>;
export type TReceiptOptions = z.infer<typeof receiptOptionsSchema>;
export type TReceipt = z.infer<typeof receiptSchema>;
export type TReceiptName = z.infer<typeof receiptNameSchema>;
export type TReceiptCategoryCreate = z.infer<typeof receiptCategoryCreateSchema>;
export type TReceiptDetails = z.infer<typeof receiptDetailsSchema>;
export type TReceiptCreate = z.infer<typeof receiptCreateSchema>;
export type TReceiptUpdate = z.infer<typeof receiptUpdateSchema>;
export type TReceiptFilter = z.infer<typeof receiptFilterSchema>;
export type TReceiptListQuery = z.infer<typeof receiptListQuerySchema>;
export type TReceiptPage = z.infer<typeof receiptPageSchema>;
export type TReceiptReportGroup = z.infer<typeof receiptReportGroupSchema>;
export type TReceiptReport = z.infer<typeof receiptReportSchema>;
export type TReceiptScan = z.infer<typeof receiptScanSchema>;
