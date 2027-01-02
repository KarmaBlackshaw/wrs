import { z } from "zod";
import { pageOf } from "../common.ts";
import { paymentCreateSchema, paymentListQuerySchema, paymentSchema } from "../payment.ts";
import { queryArgs } from "./args.ts";

export const paymentRpc = {
  create_payment: { args: z.strictObject({ body: paymentCreateSchema }), result: paymentSchema },
  list_payments: { args: queryArgs(paymentListQuerySchema), result: pageOf(paymentSchema) },
};
