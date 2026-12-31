import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../createDb.ts";

export const dumpRows = async ({ db, query }: { db: Kysely<TDatabase>; query: string }) => {
  const { dump } = await db
    .selectFrom(sql`(${sql.raw(query)})`.as("r"))
    .select(sql<string>`coalesce(json_agg(r order by r::text collate "C"), '[]')::text`.as("dump"))
    .executeTakeFirstOrThrow();

  return dump;
};
