import { z } from "zod";
import {
  creditAgingSchema,
  customerCreateSchema,
  customerCreditBodySchema,
  customerListQuerySchema,
  customerOwnershipListQuerySchema,
  customerOwnershipSchema,
  customerReleaseBodySchema,
  customerUpdateSchema,
  customerWaiverBodySchema,
  distributeCommitSchema,
  distributePreviewBodySchema,
  distributeProposalSchema,
  storedCustomerSchema,
} from "../customer.ts";
import { pageOf } from "../common.ts";
import { lookupIdSchema, noArgsSchema, queryArgs } from "./args.ts";

export const customerRpc = {
  list_customers: { args: queryArgs(customerListQuerySchema), result: pageOf(storedCustomerSchema) },
  get_customer: { args: z.strictObject({ id: lookupIdSchema }), result: storedCustomerSchema },
  create_customer: { args: z.strictObject({ body: customerCreateSchema }), result: storedCustomerSchema },
  update_customer: { args: z.strictObject({ id: lookupIdSchema, body: customerUpdateSchema }), result: storedCustomerSchema },
  approve_customer: { args: z.strictObject({ id: lookupIdSchema }), result: storedCustomerSchema },
  set_customer_credit: { args: z.strictObject({ id: lookupIdSchema, body: customerCreditBodySchema }), result: storedCustomerSchema },
  set_customer_deposit_waiver: { args: z.strictObject({ id: lookupIdSchema, body: customerWaiverBodySchema }), result: storedCustomerSchema },
  list_customer_ownerships: {
    args: z.strictObject({ id: lookupIdSchema, ...queryArgs(customerOwnershipListQuerySchema).shape }),
    result: pageOf(customerOwnershipSchema),
  },
  release_customer: { args: z.strictObject({ id: lookupIdSchema, body: customerReleaseBodySchema }), result: storedCustomerSchema },
  preview_distribution: { args: z.strictObject({ body: distributePreviewBodySchema }), result: distributeProposalSchema },
  commit_distribution: { args: z.strictObject({ body: distributeCommitSchema }), result: z.null() },
  get_credit_aging: { args: noArgsSchema, result: creditAgingSchema },
};
