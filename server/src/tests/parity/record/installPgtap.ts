import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const ARCHIVE = fileURLToPath(new URL("./pgtap.tar.gz", import.meta.resolve("@electric-sql/pglite-pgtap")));
const ENTRY = "share/postgresql/extension/pgtap--1.3.5.sql";
const MAX_BYTES = 10 * 1024 * 1024;

const run = promisify(execFile);

export const installPgtap = async (db: Kysely<TDatabase>) => {
  const { stdout } = await run("tar", ["-xzOf", ARCHIVE, ENTRY], { maxBuffer: MAX_BYTES });

  await db.transaction().execute(async (trx) => {
    await sql`set local search_path = extensions`.execute(trx);
    await sql.raw(stdout).execute(trx);
  });
};
