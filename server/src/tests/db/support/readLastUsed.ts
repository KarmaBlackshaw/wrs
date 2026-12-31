import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readLastUsed = async (db: Kysely<TDatabase>) => {
  const { last_used_at } = await db.selectFrom("sessions").select("last_used_at").executeTakeFirstOrThrow();

  return last_used_at;
};
