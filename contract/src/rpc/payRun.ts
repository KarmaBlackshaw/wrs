import { z } from "zod";
import {
  payAdjustmentBodySchema,
  payLineDaysBodySchema,
  payRunCreateSchema,
  payRunDetailSchema,
  payRunSchema,
  payslipSchema,
  shortageDismissBodySchema,
  shortageExcludeBodySchema,
} from "../payroll.ts";
import { lookupIdSchema, noArgsSchema, objectBody } from "./args.ts";

export const payRunRpc = {
  list_pay_runs: { args: noArgsSchema, result: z.array(payRunSchema) },
  get_pay_run: { args: z.strictObject({ id: lookupIdSchema }), result: payRunDetailSchema },
  create_pay_run: { args: z.strictObject({ body: payRunCreateSchema }), result: payRunDetailSchema },
  recompute_pay_run: { args: z.strictObject({ id: lookupIdSchema }), result: payRunDetailSchema },
  finalize_pay_run: { args: z.strictObject({ id: lookupIdSchema }), result: payRunDetailSchema },
  add_pay_adjustment: { args: z.strictObject({ id: lookupIdSchema, body: payAdjustmentBodySchema }), result: payRunDetailSchema },
  update_pay_line_days: {
    args: z.strictObject({ id: lookupIdSchema, employee_id: lookupIdSchema, body: objectBody(payLineDaysBodySchema) }),
    result: payRunDetailSchema,
  },
  exclude_pay_run_shortage: {
    args: z.strictObject({ id: lookupIdSchema, shortage_id: lookupIdSchema, body: objectBody(shortageExcludeBodySchema) }),
    result: payRunDetailSchema,
  },
  dismiss_pay_run_shortage: {
    args: z.strictObject({ id: lookupIdSchema, shortage_id: lookupIdSchema, body: objectBody(shortageDismissBodySchema) }),
    result: payRunDetailSchema,
  },
  get_my_payslip: { args: z.strictObject({ run_id: lookupIdSchema }), result: payslipSchema },
};
