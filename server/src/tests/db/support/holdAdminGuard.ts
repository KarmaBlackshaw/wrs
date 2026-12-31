import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "./holdTransaction.ts";

export const holdAdminGuard = async (db: Kysely<TDatabase>) => {
  const held = await holdTransaction(db);
  await sql`select pg_advisory_xact_lock(hashtext('app.admin_guard'))`.execute(held);

  return held;
};
