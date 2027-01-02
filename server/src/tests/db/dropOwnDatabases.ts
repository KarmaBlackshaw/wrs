import { sql } from "kysely";
import { afterAll } from "vitest";
import { ADMIN_DATABASE } from "../../db/local/resolveLocalDatabase.ts";
import { toDatabaseUrl } from "../../db/local/toDatabaseUrl.ts";
import { openDb } from "./support/openDb.ts";
import { ownDatabaseUrls } from "./support/ownDatabaseUrls.ts";
import { toDatabaseName } from "./support/toDatabaseName.ts";

afterAll(async () => {
  for (const url of ownDatabaseUrls) {
    const admin = openDb(toDatabaseUrl({ url, database: ADMIN_DATABASE }));

    try {
      await sql`drop database if exists ${sql.id(toDatabaseName(url))} with (force)`.execute(admin);
    } finally {
      await admin.destroy();
    }
  }
});
