import { z } from "zod";
import { ERROR_CODES } from "./rules/errorCodes.ts";
import { MONEY_MAX, MONEY_MIN } from "./rules/moneyLimits.ts";

export const idSchema = z.uuid();
export const moneySchema = z.number().int().min(MONEY_MIN).max(MONEY_MAX);
export const sumSchema = z.number().int();
export const isoDateSchema = z.iso.date().refine((date) => !date.startsWith("0000-"));
export const isoDateTimeSchema = z.iso.datetime().refine((at) => !at.startsWith("0000-"));

const PAGE_MAX = 2_147_483_647;

export const trimmedTextSchema = ({ min = 0, max }: { min?: number; max: number }) => z.string().trim().min(min).max(max);

export const pageQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .refine((page) => page <= PAGE_MAX)
    .optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  q: trimmedTextSchema({ max: 100 }).optional(),
});

export const dateRangeQuerySchema = z.object({ from: isoDateSchema.optional(), to: isoDateSchema.optional() });

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int(), page: z.number().int(), pageSize: z.number().int() });

export type TPage<T> = { items: T[]; total: number; page: number; pageSize: number };

export const errorCodeSchema = z.enum(ERROR_CODES);

export type TErrorCode = z.infer<typeof errorCodeSchema>;

export type TErrorDetails = Record<string, unknown>;

export type TErrorEnvelope = { code: TErrorCode; message: string; details?: TErrorDetails };
