import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const lockExpense = async (trx: Transaction<TDatabase>, id: string | null) => {
  const expense = await trx
    .selectFrom("expenses")
    .select(["id", "amount", "source", "drawer_session_id as drawerSessionId", "consumable_id as consumableId", "qty"])
    .where("id", "=", id)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();

  if (!expense) {
    throw new DomainError({ statusCode: 404, code: "not_found", message: "Expense not found." });
  }

  return expense;
};

export type TLockedExpense = Awaited<ReturnType<typeof lockExpense>>;
