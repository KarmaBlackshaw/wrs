import { z } from "zod";
import { ERROR_CODES } from "./rules/errorCodes.ts";
import { MONEY_MAX, MONEY_MIN } from "./rules/moneyLimits.ts";

export const idSchema = z.uuid();
export const moneySchema = z.number().int().min(MONEY_MIN).max(MONEY_MAX);
export const isoDateSchema = z.iso.date();
export const isoDateTimeSchema = z.iso.datetime();

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  q: z.string().trim().max(100).optional(),
});

export const dateRangeQuerySchema = z.object({ from: isoDateSchema.optional(), to: isoDateSchema.optional() });

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int(), page: z.number().int(), pageSize: z.number().int() });

export type TPage<T> = { items: T[]; total: number; page: number; pageSize: number };

export const errorCodeSchema = z.enum(ERROR_CODES);

export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  code: errorCodeSchema,
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export type TErrorCode = z.infer<typeof errorCodeSchema>;
export type TApiError = z.infer<typeof apiErrorSchema>;
