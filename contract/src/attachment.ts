import { z } from "zod";
import { idSchema, isoDateTimeSchema } from "./common.ts";
import { fileMimeSchema } from "./file.ts";

export const attachmentRecordTypeSchema = z.enum([
  "customer",
  "delivery",
  "payment",
  "expense",
  "consumable",
  "walk_in_sale",
  "trip",
  "drawer_session",
  "loan",
  "employee",
  "purchase_order",
  "supplier",
  "credit_adjustment",
]);

export const attachmentSchema = z.object({
  id: idSchema,
  recordType: attachmentRecordTypeSchema,
  recordId: idSchema,
  fileId: idSchema,
  originalName: z.string(),
  mime: fileMimeSchema,
  size: z.number().int(),
  createdBy: idSchema,
  createdByName: z.string(),
  createdAt: isoDateTimeSchema,
  canRemove: z.boolean(),
});

export const attachmentTargetSchema = z.object({ recordType: attachmentRecordTypeSchema, recordId: idSchema });

export const attachmentCreateBodySchema = attachmentTargetSchema.extend({ fileId: idSchema });

export const attachmentListSchema = z.object({ items: z.array(attachmentSchema), canAdd: z.boolean() });

export type TAttachmentRecordType = z.infer<typeof attachmentRecordTypeSchema>;
export type TAttachment = z.infer<typeof attachmentSchema>;
export type TAttachmentTarget = z.infer<typeof attachmentTargetSchema>;
export type TAttachmentCreateBody = z.infer<typeof attachmentCreateBodySchema>;
export type TAttachmentList = z.infer<typeof attachmentListSchema>;
