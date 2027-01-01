import { z } from "zod";
import { pageOf } from "../common.ts";
import { waiverRequestRejectBodySchema } from "../customer.ts";
import { installmentSchema, loanListQuerySchema, loanReleaseBodySchema, loanRequestSchema, loanSchema } from "../loan.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const loanRpc = {
  request_loan: { args: z.strictObject({ body: loanRequestSchema }), result: loanSchema },
  list_loans: { args: queryArgs(loanListQuerySchema), result: pageOf(loanSchema) },
  get_loan_schedule: { args: z.strictObject({ id: lookupIdSchema }), result: z.array(installmentSchema) },
  reject_loan: { args: z.strictObject({ id: lookupIdSchema, body: waiverRequestRejectBodySchema }), result: loanSchema },
  release_loan: { args: z.strictObject({ id: lookupIdSchema, body: loanReleaseBodySchema }), result: loanSchema },
};
