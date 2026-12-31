import { sql } from "kysely";
import { openDb } from "./openDb.ts";
import { toDatabaseName } from "./toDatabaseName.ts";
import { toOwnDatabaseUrl } from "./toOwnDatabaseUrl.ts";

export const createPlainDatabase = async (url: string) => {
  const ownUrl = toOwnDatabaseUrl(url);
  const db = openDb(url);

  try {
    await sql`create database ${sql.id(toDatabaseName(ownUrl))}`.execute(db);
  } finally {
    await db.destroy();
  }

  return ownUrl;
};
