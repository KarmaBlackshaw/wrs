import { z } from "zod";
import { idSchema, isoDateTimeSchema } from "./common.ts";
import { FILE_MIMES } from "./rules/fileMimes.ts";

export const fileMimeSchema = z.enum(FILE_MIMES);

export const fileSchema = z.object({
  id: idSchema,
  originalName: z.string(),
  mime: fileMimeSchema,
  size: z.number().int(),
  uploadedBy: idSchema,
  uploadedByName: z.string(),
  createdAt: isoDateTimeSchema,
});

export const fileCreateBodySchema = z.object({
  id: idSchema,
  originalName: z.string(),
  mime: z.unknown().optional(),
  size: z.unknown().optional(),
  uploadedBy: z.unknown().optional(),
});

export type TFileMime = z.infer<typeof fileMimeSchema>;
export type TFile = z.infer<typeof fileSchema>;
export type TFileCreateBody = z.infer<typeof fileCreateBodySchema>;
