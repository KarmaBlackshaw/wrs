import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectExpenses } from "./selectExpenses.ts";
import { toExpense } from "./toExpense.ts";

export const readExpense = async (trx: Transaction<TDatabase>, id: string) => {
  const expense = await selectExpenses(trx).where("x.id", "=", id).executeTakeFirstOrThrow();

  return toExpense(expense);
};
