import type { Kysely } from "kysely";
import { describe, expect, inject, test } from "vitest";
import type { TDatabase } from "../../db/createDb.ts";
import { dumpRows } from "../../db/local/dumpRows.ts";
import { migrateToLatest } from "../../db/migrateToLatest.ts";
import { readCatalog } from "./catalog/readCatalog.ts";
import { countRows } from "./support/countRows.ts";
import { createPlainDatabase } from "./support/createPlainDatabase.ts";
import { listTables } from "./support/listTables.ts";
import { openOwnDb } from "./support/openOwnDb.ts";
import { REFERENCE_ROW_COUNTS } from "./support/referenceTables.ts";

const countReferenceRows = async (db: Kysely<TDatabase>) => {
  const counts: Record<string, number | undefined> = {};

  for (const table of Object.keys(REFERENCE_ROW_COUNTS)) {
    counts[table] = await countRows({ db, query: `select * from public.${table}` });
  }

  return counts;
};

const expectMigrated = async (db: Kysely<TDatabase>) => {
  const tables = await listTables({ db, schema: "public" });
  const kyselyTables = await listTables({ db, schema: "app" });
  const counts = await countReferenceRows(db);

  expect(tables).toHaveLength(64);
  expect(kyselyTables).toEqual(["kysely_migration", "kysely_migration_lock"]);
  expect(counts).toEqual(REFERENCE_ROW_COUNTS);
};

const readState = async (db: Kysely<TDatabase>) => {
  const catalog = await readCatalog(db);
  const migrations = await dumpRows({ db, query: "select * from app.kysely_migration" });
  const rows: string[] = [];

  for (const table of Object.keys(REFERENCE_ROW_COUNTS)) {
    const dump = await dumpRows({ db, query: `select * from public.${table}` });
    rows.push(dump);
  }

  return { catalog, migrations, rows };
};

describe("migrateToLatest", () => {
  test("builds the tables and reference rows in a plain database", async () => {
    const url = await createPlainDatabase(inject("nodeUrl"));
    const db = openOwnDb(url);

    await migrateToLatest(db);

    await expectMigrated(db);
  });

  test("changes nothing on a second run", async () => {
    const url = await createPlainDatabase(inject("nodeUrl"));
    const db = openOwnDb(url);
    await migrateToLatest(db);
    const before = await readState(db);

    await migrateToLatest(db);

    const after = await readState(db);
    expect(after).toEqual(before);
  });

  test("lets two runs at once both succeed", async () => {
    const url = await createPlainDatabase(inject("nodeUrl"));
    const first = openOwnDb(url);
    const second = openOwnDb(url);

    await Promise.all([migrateToLatest(first), migrateToLatest(second)]);

    await expectMigrated(first);
  });
});
