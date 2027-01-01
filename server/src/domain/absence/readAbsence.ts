import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectAbsences } from "./selectAbsences.ts";
import { toAbsence } from "./toAbsence.ts";

export const readAbsence = async (trx: Transaction<TDatabase>, id: string) => {
  const absence = await selectAbsences(trx).where("a.id", "=", id).executeTakeFirstOrThrow();

  return toAbsence(absence);
};
