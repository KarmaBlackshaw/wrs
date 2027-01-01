import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const deleteFileRows = (db: Kysely<TDatabase>) =>
  db.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);
    await trx.deleteFrom("files").execute();
  });
