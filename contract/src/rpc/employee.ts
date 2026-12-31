import { z } from "zod";
import { pageOf } from "../common.ts";
import {
  employeeAccessBodySchema,
  employeeAccessSchema,
  employeeCreateSchema,
  employeeDetailSchema,
  employeeListQuerySchema,
  employeeOptionSchema,
  employeeOptionsQuerySchema,
  employeePasswordBodySchema,
  employeeSchema,
  employeeUpdateSchema,
} from "../employee.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const employeeRpc = {
  list_employees: { args: queryArgs(employeeListQuerySchema), result: pageOf(employeeSchema) },
  list_employee_options: { args: queryArgs(employeeOptionsQuerySchema), result: z.array(employeeOptionSchema) },
  get_employee: { args: z.strictObject({ id: lookupIdSchema }), result: employeeDetailSchema },
  create_employee: { args: z.strictObject({ body: employeeCreateSchema.extend({ active: z.unknown().optional() }) }), result: employeeSchema },
  update_employee: {
    args: z.strictObject({ id: lookupIdSchema, body: employeeUpdateSchema.extend({ username: z.unknown().optional() }) }),
    result: employeeSchema,
  },
  set_employee_password: { args: z.strictObject({ id: lookupIdSchema, body: employeePasswordBodySchema }), result: z.null() },
  get_employee_access: { args: z.strictObject({ id: lookupIdSchema }), result: employeeAccessSchema },
  set_employee_access: { args: z.strictObject({ id: lookupIdSchema, body: employeeAccessBodySchema }), result: employeeAccessSchema },
};
