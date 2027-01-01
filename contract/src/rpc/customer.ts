import { z } from "zod";
import {
  customerCreateSchema,
  customerCreditBodySchema,
  customerListQuerySchema,
  customerUpdateSchema,
  customerWaiverBodySchema,
  storedCustomerSchema,
} from "../customer.ts";
import { pageOf } from "../common.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const customerRpc = {
  list_customers: { args: queryArgs(customerListQuerySchema), result: pageOf(storedCustomerSchema) },
  get_customer: { args: z.strictObject({ id: lookupIdSchema }), result: storedCustomerSchema },
  create_customer: { args: z.strictObject({ body: customerCreateSchema }), result: storedCustomerSchema },
  update_customer: {
    args: z.strictObject({ id: lookupIdSchema, body: customerUpdateSchema.extend({ id: z.unknown().optional(), allowDuplicateName: z.unknown().optional() }) }),
    result: storedCustomerSchema,
  },
  approve_customer: { args: z.strictObject({ id: lookupIdSchema }), result: storedCustomerSchema },
  set_customer_credit: { args: z.strictObject({ id: lookupIdSchema, body: customerCreditBodySchema }), result: storedCustomerSchema },
  set_customer_deposit_waiver: { args: z.strictObject({ id: lookupIdSchema, body: customerWaiverBodySchema }), result: storedCustomerSchema },
};
