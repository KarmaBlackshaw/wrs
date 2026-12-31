import { z } from "zod";
import { pageOf } from "../common.ts";
import {
  employeeAccessBodySchema,
  employeeAccessSchema,
  employeeListQuerySchema,
  employeeOptionSchema,
  employeeOptionsQuerySchema,
  employeeSchema,
} from "../employee.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const employeeRpc = {
  list_employees: { args: queryArgs(employeeListQuerySchema), result: pageOf(employeeSchema) },
  list_employee_options: { args: queryArgs(employeeOptionsQuerySchema), result: z.array(employeeOptionSchema) },
  get_employee_access: { args: z.strictObject({ id: lookupIdSchema }), result: employeeAccessSchema },
  set_employee_access: { args: z.strictObject({ id: lookupIdSchema, body: employeeAccessBodySchema }), result: employeeAccessSchema },
};
