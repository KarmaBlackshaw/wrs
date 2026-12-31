import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { findIds } from "./findIds.ts";

export const readKnownIds = async (db: Kysely<TDatabase>): Promise<ReadonlySet<string>> => {
  const { rows: tables } = await sql<{ name: string }>`
    select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('public', 'auth', 'storage')
  `.execute(db);

  const ids = new Set<string>();

  for (const { name } of tables) {
    const { rows } = await sql<{ text: string }>`select t::text as text from ${sql.raw(name)} t`.execute(db);

    for (const id of rows.flatMap(({ text }) => findIds(text))) {
      ids.add(id);
    }
  }

  return ids;
};
