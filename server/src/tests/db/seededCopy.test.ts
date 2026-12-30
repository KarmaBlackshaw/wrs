import { sql, type Kysely } from "kysely";
import { afterAll, describe, expect, inject, onTestFinished, test } from "vitest";
import type { TDatabase } from "../../db/createDb.ts";
import { buildDatabase } from "../../db/local/buildDatabase.ts";
import { dumpRows } from "../../db/local/dumpRows.ts";
import { toSourceQuery } from "../../db/local/toSourceQuery.ts";
import { countRows } from "./support/countRows.ts";
import { listTables } from "./support/listTables.ts";
import { openDb } from "./support/openDb.ts";
import { REFERENCE_ROW_COUNTS } from "./support/referenceTables.ts";
import { toOwnDatabaseUrl } from "./support/toOwnDatabaseUrl.ts";

const oracle = openDb(inject("oracleUrl"));
const node = openDb(inject("nodeUrl"));

const readPositions = async (db: Kysely<TDatabase>) => {
  const { rows } = await sql<{ name: string; position: string | null }>`
    select sequencename as name, last_value::text as position from pg_sequences where schemaname = 'public' order by sequencename
  `.execute(db);

  return rows;
};

const toTableQuery = (table: string) => `select * from public.${table}`;

afterAll(async () => {
  await oracle.destroy();
  await node.destroy();
});

describe("seeded copy", () => {
  test("holds 64 tables with the rows and row counts of its source", async () => {
    const tables = await listTables({ db: node, schema: "public" });
    const differing: string[] = [];
    const sourceCounts: Record<string, number | undefined> = {};
    const copiedCounts: Record<string, number | undefined> = {};

    for (const table of tables) {
      const sourceRows = await dumpRows({ db: oracle, query: toSourceQuery(table) });
      const copiedRows = await dumpRows({ db: node, query: toTableQuery(table) });
      sourceCounts[table] = await countRows({ db: oracle, query: toSourceQuery(table) });
      copiedCounts[table] = await countRows({ db: node, query: toTableQuery(table) });

      if (sourceRows !== copiedRows) {
        differing.push(table);
      }
    }

    expect(tables).toHaveLength(64);
    expect(differing).toEqual([]);
    expect(copiedCounts).toEqual(sourceCounts);
    expect(copiedCounts.file_objects).toBe(4);
    expect(copiedCounts.sessions).toBe(0);
    expect(copiedCounts.employee_credentials).toBeGreaterThan(0);
  });

  test("continues both identity sequences from the same position", async () => {
    const sourcePositions = await readPositions(oracle);
    const copiedPositions = await readPositions(node);

    expect(copiedPositions).toHaveLength(2);
    expect(copiedPositions.filter(({ position }) => position == null)).toEqual([]);
    expect(copiedPositions).toEqual(sourcePositions);
  });

  test("starts an empty database with the reference rows of the oracle", async () => {
    const url = toOwnDatabaseUrl(inject("nodeUrl"));
    await buildDatabase(url);
    const empty = openDb(url);
    onTestFinished(() => empty.destroy());

    for (const table of Object.keys(REFERENCE_ROW_COUNTS)) {
      const query = `select to_jsonb(t) - 'created_at' - 'updated_at' as row from public.${table} t`;

      const sourceRows = await dumpRows({ db: oracle, query });
      const emptyRows = await dumpRows({ db: empty, query });

      expect(emptyRows, table).toBe(sourceRows);
      expect(emptyRows, table).not.toBe("[]");
    }
  });
});
