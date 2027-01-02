import { z } from "zod";
import { idSchema, isoDateSchema, isoDateTimeSchema, moneySchema, pageOf, pageQuerySchema, sumSchema } from "./common.ts";
import { agingBucketSchema } from "./customer.ts";
import { paymentMethodSchema } from "./payment.ts";
import { MONEY_MAX } from "./rules/moneyLimits.ts";

const MAX_STATEMENT_DAYS = 366;
const DAY_MS = 86_400_000;

export const ledgerKindSchema = z.enum(["charge", "payment", "adjustment"]);
export const ledgerRefTypeSchema = z.enum(["delivery", "walk_in_sale", "payment", "adjustment"]);

export const receivableBucketsSchema = z.object({
  current: sumSchema,
  "7": sumSchema,
  "15": sumSchema,
  "30+": sumSchema,
});

export const receivableSchema = z.object({
  customerId: idSchema,
  name: z.string(),
  phone: z.string(),
  creditBalance: sumSchema,
  creditLimit: moneySchema.nullable(),
  agingBucket: agingBucketSchema.nullable(),
  oldestUnpaidOn: isoDateSchema.nullable(),
  lastPaymentAt: isoDateTimeSchema.nullable(),
  buckets: receivableBucketsSchema,
});

export const receivableTotalsSchema = z.object({
  balance: sumSchema,
  customers: z.number().int(),
  buckets: receivableBucketsSchema,
});

export const receivablePageSchema = pageOf(receivableSchema).extend({ totals: receivableTotalsSchema });

export const receivableListQuerySchema = pageQuerySchema.extend({ aging: agingBucketSchema.optional() });

export const ledgerEntrySchema = z.object({
  id: idSchema,
  refType: ledgerRefTypeSchema,
  kind: ledgerKindSchema,
  occurredAt: isoDateTimeSchema,
  description: z.string(),
  charge: moneySchema,
  credit: moneySchema,
  openAmount: moneySchema.nullable(),
  balance: sumSchema,
});

export const ledgerPageSchema = pageOf(ledgerEntrySchema).extend({ summary: receivableSchema });

export const ledgerQuerySchema = pageQuerySchema.omit({ q: true });

export const statementQuerySchema = z.object({ from: isoDateSchema, to: isoDateSchema }).refine(
  ({ from, to }) => {
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;

    return days >= 0 && days <= MAX_STATEMENT_DAYS;
  },
  { path: ["to"] }
);

export const statementEntrySchema = ledgerEntrySchema.omit({ openAmount: true });

export const statementAgingSchema = z.object({ bucket: agingBucketSchema, total: sumSchema });

export const statementSchema = z.object({
  customer: z.object({ customerId: idSchema, name: z.string(), phone: z.string(), creditLimit: moneySchema.nullable() }),
  from: isoDateSchema,
  to: isoDateSchema,
  openingBalance: sumSchema,
  totalCharges: sumSchema,
  totalCredits: sumSchema,
  closingBalance: sumSchema,
  entries: z.array(statementEntrySchema),
  aging: z.array(statementAgingSchema),
  generatedAt: isoDateTimeSchema,
});

export const receivablePaymentCreateSchema = z.object({
  id: idSchema.optional(),
  customerId: idSchema,
  amount: moneySchema.min(1),
  method: paymentMethodSchema,
});

export const creditAdjustmentCreateSchema = z.object({
  id: idSchema.optional(),
  customerId: idSchema,
  amount: z
    .number()
    .int()
    .min(-MONEY_MAX)
    .max(MONEY_MAX)
    .refine((value) => value !== 0),
  reason: z.string().trim().min(1).max(255),
});

export const creditAdjustmentSchema = z.object({
  id: idSchema,
  customerId: idSchema,
  amount: z.number().int(),
  reason: z.string(),
  createdBy: idSchema,
  createdAt: isoDateTimeSchema,
});

export type TLedgerKind = z.infer<typeof ledgerKindSchema>;
export type TLedgerRefType = z.infer<typeof ledgerRefTypeSchema>;
export type TReceivableBuckets = z.infer<typeof receivableBucketsSchema>;
export type TReceivable = z.infer<typeof receivableSchema>;
export type TReceivableTotals = z.infer<typeof receivableTotalsSchema>;
export type TReceivablePage = z.infer<typeof receivablePageSchema>;
export type TReceivableListQuery = z.infer<typeof receivableListQuerySchema>;
export type TLedgerEntry = z.infer<typeof ledgerEntrySchema>;
export type TLedgerPage = z.infer<typeof ledgerPageSchema>;
export type TLedgerQuery = z.infer<typeof ledgerQuerySchema>;
export type TStatementQuery = z.infer<typeof statementQuerySchema>;
export type TStatementEntry = z.infer<typeof statementEntrySchema>;
export type TStatementAging = z.infer<typeof statementAgingSchema>;
export type TStatement = z.infer<typeof statementSchema>;
export type TReceivablePaymentCreate = z.infer<typeof receivablePaymentCreateSchema>;
export type TCreditAdjustmentCreate = z.infer<typeof creditAdjustmentCreateSchema>;
export type TCreditAdjustment = z.infer<typeof creditAdjustmentSchema>;
