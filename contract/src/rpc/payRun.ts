import { z } from "zod";
import { payRunCreateSchema, payRunDetailSchema, payRunSchema } from "../payroll.ts";
import { lookupIdSchema, noArgsSchema } from "./args.ts";

export const payRunRpc = {
  list_pay_runs: { args: noArgsSchema, result: z.array(payRunSchema) },
  get_pay_run: { args: z.strictObject({ id: lookupIdSchema }), result: payRunDetailSchema },
  create_pay_run: { args: z.strictObject({ body: payRunCreateSchema }), result: payRunDetailSchema },
  recompute_pay_run: { args: z.strictObject({ id: lookupIdSchema }), result: payRunDetailSchema },
  finalize_pay_run: { args: z.strictObject({ id: lookupIdSchema }), result: payRunDetailSchema },
};
