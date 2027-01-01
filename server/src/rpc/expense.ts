import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { createExpense } from "../domain/expense/createExpense.ts";
import { deleteExpense } from "../domain/expense/deleteExpense.ts";
import { listExpenseCategories } from "../domain/expense/listExpenseCategories.ts";
import { listExpenses } from "../domain/expense/listExpenses.ts";
import { updateExpense } from "../domain/expense/updateExpense.ts";
import { toBodyReader } from "../lib/validation/toBodyReader.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const createArgs = z.strictObject({ body: z.unknown().optional() });

export const expenseRpc = {
  create_expense: defineRpc(
    { args: createArgs, result: rpcContract.create_expense.result },
    {
      access: { kind: "anyOf", permissions: ["expenses.manage", "expenses.record"], inHandler: "outside the cashier workspace it needs expenses.manage" },
      handle: (ctx, raw) => createExpense(ctx, { readBody: toBodyReader(raw) }),
    }
  ),
  update_expense: defineRpc(rpcContract.update_expense, {
    access: { kind: "anyOf", permissions: ["expenses.manage"] },
    handle: updateExpense,
  }),
  delete_expense: defineRpc(rpcContract.delete_expense, {
    access: { kind: "anyOf", permissions: ["expenses.manage"] },
    handle: deleteExpense,
  }),
  list_expenses: defineRpc(rpcContract.list_expenses, {
    access: { kind: "anyOf", permissions: ["expenses.view"] },
    handle: listExpenses,
  }),
  list_expense_categories: defineRpc(rpcContract.list_expense_categories, {
    access: { kind: "anyOf", permissions: ["expenses.view", "expenses.record"] },
    handle: listExpenseCategories,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
