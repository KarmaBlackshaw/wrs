import { CompiledQuery, sql } from "kysely";
import { describe, expect, inject, test } from "vitest";
import { copyRows } from "../../db/local/copyRows.ts";
import { DISPOSABLE_MARKER } from "../../db/local/disposableMarker.ts";
import { MARK_QUERY, type TMarkRow } from "../../db/local/isDisposable.ts";
import { recreateDatabase } from "../../db/local/recreateDatabase.ts";
import { migrateToLatest } from "../../db/migrateToLatest.ts";
import { countRows } from "./support/countRows.ts";
import { createPlainDatabase } from "./support/createPlainDatabase.ts";
import { openOwnDb } from "./support/openOwnDb.ts";
import { REFERENCE_ROW_COUNTS } from "./support/referenceTables.ts";
import { toDatabaseName } from "./support/toDatabaseName.ts";
import { toOwnDatabaseUrl } from "./support/toOwnDatabaseUrl.ts";

const readDatabase = async (url: string) => {
  const admin = openOwnDb(inject("nodeUrl"));
  const name = toDatabaseName(url);
  const { rows: marks } = await admin.executeQuery<TMarkRow>(CompiledQuery.raw(MARK_QUERY, [name]));
  const { rows: ids } = await sql<{ oid: number }>`select oid from pg_database where datname = ${name}`.execute(admin);

  return { mark: marks[0]?.mark, oid: ids[0]?.oid };
};

describe("disposable marker", () => {
  test("refuses to recreate an existing database without the marker and leaves it in place", async () => {
    const url = await createPlainDatabase(inject("nodeUrl"));
    const before = await readDatabase(url);

    const recreation = recreateDatabase(url);

    await expect(recreation).rejects.toThrow(`is not marked "${DISPOSABLE_MARKER}"`);
    const after = await readDatabase(url);
    expect(before.oid).toBeDefined();
    expect(after.oid).toBe(before.oid);
  });

  test("is not written by a migration", async () => {
    const url = await createPlainDatabase(inject("nodeUrl"));
    const db = openOwnDb(url);

    await migrateToLatest(db);

    const { mark } = await readDatabase(url);
    expect(mark).toBeNull();
  });

  test("is written by recreateDatabase", async () => {
    const url = toOwnDatabaseUrl(inject("nodeUrl"));

    await recreateDatabase(url);

    const { mark } = await readDatabase(url);
    expect(mark).toBe(DISPOSABLE_MARKER);
  });

  test("is required of a copy target, which otherwise keeps its rows", async () => {
    const url = await createPlainDatabase(inject("nodeUrl"));
    const target = openOwnDb(url);
    const oracle = openOwnDb(inject("oracleUrl"));
    await migrateToLatest(target);

    const copy = copyRows({ from: oracle, to: target });

    await expect(copy).rejects.toThrow(`is not marked "${DISPOSABLE_MARKER}"`);
    const permissions = await countRows({ db: target, query: "select * from public.permissions" });
    const employees = await countRows({ db: target, query: "select * from public.employees" });
    expect(permissions).toBe(REFERENCE_ROW_COUNTS.permissions);
    expect(employees).toBe(0);
  });
});
