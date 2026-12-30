import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const countRows = async ({ db, query }: { db: Kysely<TDatabase>; query: string }) => {
  const { rows } = await sql.raw<{ count: number }>(`select count(*) as count from (${query}) r`).execute(db);

  return rows[0]?.count;
};
