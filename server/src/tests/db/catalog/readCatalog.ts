import { readFile } from "node:fs/promises";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const QUERY_FILE = new URL("catalogQuery.sql", import.meta.url);

export const readCatalog = async (db: Kysely<TDatabase>) => {
  const query = await readFile(QUERY_FILE, "utf8");
  const { rows } = await sql.raw<{ object: string; definition: string }>(query).execute(db);

  return rows.map(({ object, definition }) => `${object}: ${definition}`);
};
