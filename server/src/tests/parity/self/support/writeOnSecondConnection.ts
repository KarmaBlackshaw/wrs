import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../../../db/createDb.ts";
import { toDatabaseUrl } from "../../../../db/local/toDatabaseUrl.ts";
import { openDb } from "../../../db/support/openDb.ts";

export const writeOnSecondConnection = async ({ trx, serverUrl }: { trx: Transaction<TDatabase>; serverUrl: string }) => {
  const { database } = await trx.selectNoFrom(sql<string>`current_database()`.as("database")).executeTakeFirstOrThrow();
  const db = openDb(toDatabaseUrl({ url: serverUrl, database }));

  try {
    await sql`insert into public.suppliers (id, created_at, name) values (gen_random_uuid(), now(), 'Stray supplier')`.execute(db);
  } finally {
    await db.destroy();
  }
};
