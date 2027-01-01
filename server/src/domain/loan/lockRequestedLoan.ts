import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { loanNotFound } from "../../lib/errors/loanNotFound.ts";
import { requestAlreadyDecided } from "../../lib/errors/requestAlreadyDecided.ts";

export const lockRequestedLoan = async (trx: Transaction<TDatabase>, id: string | null) => {
  const loan = await trx.selectFrom("loans").select(["id", "status"]).where("id", "=", id).forUpdate().executeTakeFirst();

  if (!loan) {
    throw loanNotFound();
  }

  if (loan.status !== "requested") {
    throw requestAlreadyDecided(loan.status);
  }

  return loan.id;
};
