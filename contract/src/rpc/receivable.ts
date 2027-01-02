import { z } from "zod";
import { paymentSchema } from "../payment.ts";
import {
  creditAdjustmentCreateSchema,
  creditAdjustmentSchema,
  ledgerPageSchema,
  ledgerQuerySchema,
  receivableListQuerySchema,
  receivablePageSchema,
  receivablePaymentCreateSchema,
  statementQuerySchema,
  statementSchema,
} from "../receivable.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const receivableRpc = {
  record_receivable_payment: { args: z.strictObject({ body: receivablePaymentCreateSchema }), result: paymentSchema },
  create_credit_adjustment: { args: z.strictObject({ body: creditAdjustmentCreateSchema }), result: creditAdjustmentSchema },
  list_receivables: { args: queryArgs(receivableListQuerySchema), result: receivablePageSchema },
  get_customer_ledger: { args: z.strictObject({ id: lookupIdSchema, ...queryArgs(ledgerQuerySchema).shape }), result: ledgerPageSchema },
  get_customer_statement: { args: z.strictObject({ id: lookupIdSchema, ...queryArgs(statementQuerySchema).shape }), result: statementSchema },
};
