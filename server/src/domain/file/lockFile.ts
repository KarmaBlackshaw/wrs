import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const lockFile = async (trx: Transaction<TDatabase>, id: string) => {
  await sql`select pg_advisory_xact_lock(hashtextextended(${`wrs.file:${id}`}::text, 0))`.execute(trx);
};
