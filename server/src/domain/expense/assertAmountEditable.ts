import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import type { TLockedExpense } from "./lockExpense.ts";

export const assertAmountEditable = async (trx: Transaction<TDatabase>, { source, drawerSessionId }: Pick<TLockedExpense, "source" | "drawerSessionId">) => {
  if (source === "owner") {
    return;
  }

  const session = await trx.selectFrom("drawer_sessions").select("closed_at as closedAt").where("id", "=", drawerSessionId).forUpdate().executeTakeFirst();

  if (!session || session.closedAt) {
    throw new DomainError({
      statusCode: 409,
      code: "expense.session_closed",
      message: "This drawer session is closed. Only category, note and receipt can change.",
    });
  }
};
