import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const lockAdminGuard = async (trx: Transaction<TDatabase>) => {
  await sql`select pg_advisory_xact_lock(hashtext('app.admin_guard'))`.execute(trx);
};
