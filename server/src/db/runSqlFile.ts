import { readFile } from "node:fs/promises";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "./createDb.ts";

export const runSqlFile = async (db: Kysely<TDatabase>, path: string) => {
  const text = await readFile(path, "utf8");
  await sql.raw(text).execute(db);
};
