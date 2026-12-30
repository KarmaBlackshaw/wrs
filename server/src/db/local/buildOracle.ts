import { stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql, type Kysely } from "kysely";
import { createDb, type TDatabase } from "../createDb.ts";
import { createPool } from "../createPool.ts";
import { listFiles } from "../listFiles.ts";
import { runSqlFile } from "../runSqlFile.ts";
import { recreateDatabase } from "./recreateDatabase.ts";

const STUB_FILE = fileURLToPath(new URL("oracleStub.sql", import.meta.url));
const SUPABASE_DIR = fileURLToPath(new URL("../../../../supabase/", import.meta.url));
const MIGRATIONS_DIR = join(SUPABASE_DIR, "migrations");
const SEED_DIR = join(SUPABASE_DIR, "seed");
const STORED_FILES_DIR = join(SEED_DIR, "files");

const runInOrder = async (db: Kysely<TDatabase>, paths: string[]) => {
  for (const path of paths) {
    await db.transaction().execute((trx) => runSqlFile(trx, path));
  }
};

const addStoredFiles = async (db: Kysely<TDatabase>) => {
  const paths = await listFiles(STORED_FILES_DIR, ".pdf");

  for (const path of paths) {
    const { size } = await stat(path);
    const number = Number(basename(path, ".pdf"));

    await sql`
      insert into storage.objects (bucket_id, name, metadata)
      values ('files', seed.scoped_id(34, ${number})::text, jsonb_build_object('mimetype', 'application/pdf', 'size', ${size}::int))
    `.execute(db);
  }
};

export const buildOracle = async ({ url, seedNow = new Date() }: { url: string; seedNow?: Date }) => {
  await recreateDatabase(url);
  const db = createDb(createPool(url));

  try {
    const migrations = await listFiles(MIGRATIONS_DIR, ".sql");
    const reference = await listFiles(join(SEED_DIR, "reference"), ".sql");
    const history = await listFiles(join(SEED_DIR, "history"), ".sql");

    // The seed clock is a session setting, so everything runs on one connection.
    await db.connection().execute(async (connection) => {
      await runInOrder(connection, [STUB_FILE, ...migrations]);
      await sql`select set_config('wrs.seed_run_now', ${seedNow.toISOString()}, false)`.execute(connection);
      await runInOrder(connection, [join(SEED_DIR, "00_framework.sql"), ...reference, ...history]);
      await addStoredFiles(connection);
      await runInOrder(connection, [join(SEED_DIR, "99_run_history.sql")]);
    });
  } finally {
    await db.destroy();
  }
};
