import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const listTables = async ({ db, schema }: { db: Kysely<TDatabase>; schema: string }) => {
  const { rows } = await sql<{ name: string }>`select tablename as name from pg_tables where schemaname = ${schema} order by tablename`.execute(db);

  return rows.map(({ name }) => name);
};
