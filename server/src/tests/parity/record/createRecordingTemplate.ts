import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "kysely";
import { listFiles } from "../../../db/listFiles.ts";
import { runSqlFile } from "../../../db/runSqlFile.ts";
import { openDb } from "../../db/support/openDb.ts";
import { toDatabaseName } from "../../db/support/toDatabaseName.ts";
import { copyDatabase } from "../rig/copyDatabase.ts";
import { installPgtap } from "./installPgtap.ts";
import { SUPABASE_DIR } from "./supabaseDir.ts";

const RECORDER_FILE = fileURLToPath(new URL("../sql/recorder.sql", import.meta.url));
const SEED_DIR = join(SUPABASE_DIR, "seed");

const prepare = async (url: string) => {
  const db = openDb(url);

  try {
    await db.transaction().execute((trx) => runSqlFile(trx, RECORDER_FILE));
    await installPgtap(db);
    const history = await listFiles(join(SEED_DIR, "history"), ".sql");

    for (const path of [join(SEED_DIR, "00_framework.sql"), ...history]) {
      await db.transaction().execute((trx) => runSqlFile(trx, path));
    }

    const { triggerCount } = await db.selectNoFrom(sql<number>`parity.trigger_count()`.as("triggerCount")).executeTakeFirstOrThrow();

    return triggerCount;
  } finally {
    await db.destroy();
  }
};

export const createRecordingTemplate = async ({ serverUrl, oracleTemplate }: { serverUrl: string; oracleTemplate: string }) => {
  const { url, drop } = await copyDatabase({ serverUrl, template: oracleTemplate });

  try {
    const triggerCount = await prepare(url);

    return { name: toDatabaseName(url), triggerCount, drop };
  } catch (error) {
    await drop();

    throw error;
  }
};
