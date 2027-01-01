import { z } from "zod";
import { payPlanCreateSchema, payPlanSchema } from "../employee.ts";
import { lookupIdSchema } from "./args.ts";

export const payPlanRpc = {
  create_pay_plan: {
    args: z.strictObject({ employee_id: lookupIdSchema, body: payPlanCreateSchema.extend({ effectiveTo: z.unknown().optional() }) }),
    result: payPlanSchema,
  },
};
