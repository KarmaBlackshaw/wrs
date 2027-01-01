import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectDrawerSessions } from "./selectDrawerSessions.ts";
import { toDrawerSession } from "./toDrawerSession.ts";

export const readDrawerSession = async (trx: Transaction<TDatabase>, id: string) => {
  const row = await selectDrawerSessions(trx).where("s.id", "=", id).executeTakeFirstOrThrow();

  return toDrawerSession(row);
};
