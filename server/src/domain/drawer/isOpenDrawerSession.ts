import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const isOpenDrawerSession = async (trx: Transaction<TDatabase>, id: string | null) => {
  const session = await trx.selectFrom("drawer_sessions").select("closed_at as closedAt").where("id", "=", id).forUpdate().executeTakeFirst();

  return session !== undefined && !session.closedAt;
};
