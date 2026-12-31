import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import type { Kysely } from "kysely";
import { Migrator } from "kysely/migration";
import type { TDatabase } from "./createDb.ts";
import { listFiles } from "./listFiles.ts";
import { runSqlFile } from "./runSqlFile.ts";

const MIGRATIONS_DIR = fileURLToPath(new URL("migrations", import.meta.url));
const MIGRATION_SCHEMA = "app";
const SQL_EXTENSION = ".sql";

export const migrateToLatest = async (db: Kysely<TDatabase>) => {
  const migrator = new Migrator({
    db,
    migrationTableSchema: MIGRATION_SCHEMA,
    provider: {
      getMigrations: async () => {
        const paths = await listFiles(MIGRATIONS_DIR, SQL_EXTENSION);

        return Object.fromEntries(paths.map((path) => [basename(path, SQL_EXTENSION), { up: (trx: Kysely<TDatabase>) => runSqlFile(trx, path) }]));
      },
    },
  });

  const { error } = await migrator.migrateToLatest();

  if (error) {
    throw error;
  }
};
