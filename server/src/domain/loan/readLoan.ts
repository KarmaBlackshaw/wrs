import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { loanNotFound } from "../../lib/errors/loanNotFound.ts";
import { selectLoans } from "./selectLoans.ts";
import { toLoan } from "./toLoan.ts";

export const readLoan = async (trx: Transaction<TDatabase>, id: string) => {
  const row = await selectLoans(trx).where("l.id", "=", id).executeTakeFirst();

  if (!row) {
    throw loanNotFound();
  }

  return toLoan(row);
};
