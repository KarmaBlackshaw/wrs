import { z } from "zod";
import { expenseCategorySchema, expenseCreateSchema, expenseListQuerySchema, expensePageSchema, expenseSchema, expenseUpdateSchema } from "../expense.ts";
import { lookupIdSchema, noArgsSchema, queryArgs } from "./args.ts";

export const expenseRpc = {
  create_expense: { args: z.strictObject({ body: expenseCreateSchema }), result: expenseSchema },
  update_expense: { args: z.strictObject({ id: lookupIdSchema, body: expenseUpdateSchema }), result: expenseSchema },
  delete_expense: { args: z.strictObject({ id: lookupIdSchema }), result: expenseSchema },
  list_expenses: { args: queryArgs(expenseListQuerySchema), result: expensePageSchema },
  list_expense_categories: { args: noArgsSchema, result: z.array(expenseCategorySchema) },
};
