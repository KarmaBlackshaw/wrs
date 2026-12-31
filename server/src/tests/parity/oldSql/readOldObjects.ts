import { readFile } from "node:fs/promises";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TOldObject } from "../types.ts";

const QUERY_FILE = new URL("../sql/oldObjects.sql", import.meta.url);

export const readOldObjects = async (db: Kysely<TDatabase>): Promise<TOldObject[]> => {
  const query = await readFile(QUERY_FILE, "utf8");

  const objects = await db
    .transaction()
    .setAccessMode("read only")
    .execute(async (trx) => {
      await sql`set local search_path = ''`.execute(trx);
      const { rows } = await sql.raw<TOldObject>(query).execute(trx);

      return rows;
    });

  return objects;
};
