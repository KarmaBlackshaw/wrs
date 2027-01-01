import { sql, type Kysely } from "kysely";
import { describe, expect, inject, onTestFinished, test } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";
import { openDb } from "../../db/support/openDb.ts";
import { copyDatabase } from "../rig/copyDatabase.ts";
import { applyState } from "../state/applyState.ts";
import { diffMappedRows } from "../state/diffMappedRows.ts";
import { readMappedRows } from "../state/readMappedRows.ts";
import type { TLock, TRowChange, TRowDiff, TState } from "../types.ts";
import { SETUP_TIME } from "../cases/support/setupTime.ts";
import { toUploadStatement } from "../cases/support/toUploadStatement.ts";

const EMPTY_STATE: TState = { hash: "base", changes: [] };
const SUPPLIER_ID = "22222222-2222-4222-8222-222222222222";
const UPLOAD_ID = "33333333-3333-4333-8333-333333333333";
const BIG_UPLOAD_ID = "44444444-4444-4444-8444-444444444444";
const NO_TYPE_ID = "55555555-5555-4555-8555-555555555555";
const SETTING_KEY = "parity.null";
const INSERT_SUPPLIER = `insert into public.suppliers (id, created_at, updated_at, name) values ('${SUPPLIER_ID}', '2026-01-01', '2026-01-01', 'Acme')`;
const SUPPLIER_LOCK = { kind: "row", table: "public.suppliers", key: SUPPLIER_ID };

const openCopy = async (template: string) => {
  const { url, drop } = await copyDatabase({ serverUrl: inject("oracleUrl"), template });
  const db = openDb(url);

  onTestFinished(async () => {
    await db.destroy();
    await drop();
  });

  return db;
};

const openSides = async () => {
  const { oracle, node } = inject("parityTemplates");
  const oracleCopy = await openCopy(oracle);
  const nodeCopy = await openCopy(node);

  return { oracle: oracleCopy, node: nodeCopy };
};

const readTables = async (db: Kysely<TDatabase>) => {
  const { rows: tables } = await sql<{ name: string }>`
    select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('public', 'auth', 'storage') order by 1
  `.execute(db);

  const texts: Record<string, string[]> = {};

  for (const { name } of tables) {
    const { rows } = await sql<{ text: string }>`select t::text as text from ${sql.table(name)} t order by t::text collate "C"`.execute(db);
    texts[name] = rows.map(({ text }) => text);
  }

  return texts;
};

const runUndone = async <T>({ db, statements, read }: { db: Kysely<TDatabase>; statements: string[]; read: (db: Kysely<TDatabase>) => Promise<T> }) => {
  const trx = await db.startTransaction().execute();

  try {
    for (const statement of statements) {
      await sql.raw(statement).execute(trx);
    }

    const result = await read(trx);

    return result;
  } finally {
    await trx.rollback().execute();
  }
};

const readValue = async <T>(db: Kysely<TDatabase>, call: string) => {
  const { value } = await db.selectNoFrom(sql.raw<T>(call).as("value")).executeTakeFirstOrThrow();

  return value;
};

const recordState = async (db: Kysely<TDatabase>, statements: string[]): Promise<TState> => {
  const changes = await runUndone({ db, statements, read: (trx) => readValue<TRowChange[]>(trx, "parity.net_changes()") });

  return { hash: "test", changes };
};

describe("applyState", () => {
  test("applies inserts, updates and deletes on both sides, and undo leaves both text-equal to an untouched copy", async () => {
    const sides = await openSides();
    const untouched = await openSides();

    const state = await recordState(sides.oracle, [
      INSERT_SUPPLIER,
      "update public.customers set address = address || ', \"gate 2\"'",
      "delete from public.role_permissions where role_id = (select role_id from public.role_permissions order by role_id limit 1)",
      "update auth.users set encrypted_password = 'other hash', updated_at = '2026-01-02'",
      "update public.employees set phone = '09170000000'",
      `insert into storage.objects (bucket_id, name, metadata) values ('files', '${UPLOAD_ID}', '{"mimetype": "image/png", "size": 12}')`,
    ]);

    const setup = [`update public.suppliers set phone = '1' where id = '${SUPPLIER_ID}'`];
    const mappedBefore = await readMappedRows(sides.oracle);

    const applied = await applyState({ ...sides, state, setup });
    const oracleTables = await readTables(sides.oracle);
    const nodeTables = await readTables(sides.node);
    const mappedAfter = await readMappedRows(sides.oracle);
    const { rows: credentials } = await sql<{ hash: string }>`select distinct password_hash as hash from public.employee_credentials`.execute(sides.node);
    const logLength = await readValue<number>(sides.node, "parity.mark()");
    const files = diffMappedRows({ before: mappedBefore, after: mappedAfter }).filter(({ table }) => table === "public.file_objects");

    expect(new Set(state.changes.map(({ table }) => table))).toEqual(
      new Set(["auth.users", "public.customers", "public.employees", "public.role_permissions", "public.suppliers", "storage.objects"])
    );

    expect(applied.notes).toEqual([]);
    expect(applied.changes).toHaveLength(state.changes.length + 1);
    expect(oracleTables["public.suppliers"]).toContainEqual(expect.stringMatching(/Acme,,1,/));
    expect(nodeTables).toMatchObject(Object.fromEntries(Object.entries(oracleTables).filter(([name]) => name.startsWith("public."))));
    expect(credentials).toEqual([{ hash: "other hash" }]);
    expect(files).toMatchObject([{ key: UPLOAD_ID, before: null, after: { mime: "image/png", size: "12" } }]);
    expect(nodeTables["public.file_objects"]).toContainEqual(expect.stringContaining(UPLOAD_ID));
    expect(logLength).toBe(0);

    await applied.undo();

    for (const side of ["oracle", "node"] as const) {
      const undone = await readTables(sides[side]);
      const expected = await readTables(untouched[side]);
      expect(undone, side).toEqual(expected);
    }
  });

  test("throws on a change row that matches nothing and leaves both sides as they were", async () => {
    const sides = await openSides();
    const inserted = await recordState(sides.oracle, [INSERT_SUPPLIER]);
    const changes = [...inserted.changes, { table: "public.roles", before: "(no such row)", after: null }];
    const before = await readTables(sides.node);

    await expect(applyState({ ...sides, state: { hash: "test", changes } })).rejects.toThrow("public.roles: deleted 0 of 1 rows");

    const after = await readTables(sides.node);
    expect(after).toEqual(before);
  });

  test.for([
    { value: "a random id", statement: INSERT_SUPPLIER.replace(`'${SUPPLIER_ID}'`, "gen_random_uuid()") },
    { value: "the transaction time", statement: "update public.customers set created_at = now()" },
  ])("throws on a setup that stores $value", async ({ statement }, { expect }) => {
    const sides = await openSides();

    await expect(applyState({ ...sides, state: EMPTY_STATE, setup: [statement] })).rejects.toThrow("The setup changed the two sides differently");
  });

  test("leaves an upload the Node table refuses out and names it", async () => {
    const sides = await openSides();

    const state = await recordState(sides.oracle, [
      `insert into storage.objects (bucket_id, name, metadata) values ('files', '${BIG_UPLOAD_ID}', '{"mimetype": "image/png", "size": "big"}')`,
    ]);

    const { notes, undo } = await applyState({ ...sides, state });
    const nodeTables = await readTables(sides.node);
    const mapped = await readMappedRows(sides.oracle);
    await undo();

    expect(notes).toEqual([expect.stringContaining(BIG_UPLOAD_ID)]);
    expect(nodeTables["public.file_objects"]).toHaveLength(4);
    expect(Object.keys(mapped["public.file_objects"] ?? {})).toHaveLength(4);
  });

  test("keeps an upload with no type and gives it an empty type", async () => {
    const sides = await openSides();

    const state = await recordState(sides.oracle, [`insert into storage.objects (bucket_id, name, metadata) values ('files', '${NO_TYPE_ID}', '{"size": 3}')`]);

    const { notes, undo } = await applyState({ ...sides, state });
    const nodeTables = await readTables(sides.node);
    const mapped = await readMappedRows(sides.oracle);
    await undo();

    expect(notes).toEqual([]);
    expect(nodeTables["public.file_objects"]).toHaveLength(5);
    expect(Object.keys(mapped["public.file_objects"] ?? {})).toHaveLength(5);
  });

  test("a setup upload reaches both sides", async () => {
    const sides = await openSides();
    const setup = [toUploadStatement({ id: UPLOAD_ID, mime: "image/png", size: 3 })];

    const readNodeUpload = async () => {
      const { rows } = await sql<{ id: string; mime: string; size: number; is_setup_time: boolean }>`
        select id, mime, size, created_at = ${SETUP_TIME}::timestamptz as is_setup_time from public.file_objects where id = ${UPLOAD_ID}
      `.execute(sides.node);

      return rows;
    };

    const readOracleUploads = async () => {
      const { rows } = await sql<{ name: string }>`select name from storage.objects where name = ${UPLOAD_ID}`.execute(sides.oracle);

      return rows;
    };

    const { undo } = await applyState({ ...sides, state: EMPTY_STATE, setup });
    const nodeRows = await readNodeUpload();
    const oracleRows = await readOracleUploads();
    await undo();
    const nodeRowsAfter = await readNodeUpload();
    const oracleRowsAfter = await readOracleUploads();

    expect(nodeRows).toEqual([{ id: UPLOAD_ID, mime: "image/png", size: 3, is_setup_time: true }]);
    expect(oracleRows).toEqual([{ name: UPLOAD_ID }]);
    expect(nodeRowsAfter).toEqual([]);
    expect(oracleRowsAfter).toEqual([]);
  });
});

describe.for(["oracle", "node"] as const)("rig.sql on the %s side", (side) => {
  const open = () => openCopy(inject("parityTemplates")[side]);
  const readRows = (db: Kysely<TDatabase>) => readValue<TRowDiff[]>(db, "parity.net_rows()");

  test("net_rows keeps SQL NULL apart from a jsonb null", async () => {
    const db = await open();

    const rows = await runUndone({
      db,
      statements: [INSERT_SUPPLIER, `insert into public.settings (key, value, effective_from) values ('${SETTING_KEY}', 'null', '2026-01-01')`],
      read: readRows,
    });

    expect(rows).toMatchObject([
      { table: "public.settings", before: null, after: { value: "null" } },
      { table: "public.suppliers", key: SUPPLIER_ID, before: null, after: { phone: null, name: "Acme" } },
    ]);
  });

  test("net_rows drops a row that was changed and restored, and splits a changed key", async () => {
    const db = await open();

    const rows = await runUndone({
      db,
      statements: [
        "set local session_replication_role = replica",
        "update public.customers set address = address || 'x'",
        "update public.customers set address = left(address, -1)",
        INSERT_SUPPLIER,
        "select parity.clear()",
        `update public.suppliers set id = '${UPLOAD_ID}' where id = '${SUPPLIER_ID}'`,
      ],
      read: readRows,
    });

    expect(rows).toMatchObject([
      { table: "public.suppliers", key: SUPPLIER_ID, before: { name: "Acme" }, after: null },
      { table: "public.suppliers", key: UPLOAD_ID, before: null, after: { name: "Acme" } },
    ]);
  });

  const LOCK_SUPPLIER = `select from public.suppliers where id = '${SUPPLIER_ID}'`;
  const UPDATE_SUPPLIER = `update public.suppliers set phone = '2' where id = '${SUPPLIER_ID}'`;
  const DELETE_SUPPLIER = `delete from public.suppliers where id = '${SUPPLIER_ID}'`;

  test.for([
    { name: "for update, then delete", statements: [`${LOCK_SUPPLIER} for update`, DELETE_SUPPLIER], locks: [{ ...SUPPLIER_LOCK, mode: "update" }] },
    { name: "delete alone", statements: [DELETE_SUPPLIER], locks: [] },
    { name: "update, then for update", statements: [UPDATE_SUPPLIER, `${LOCK_SUPPLIER} for update`], locks: [] },
    { name: "for share", statements: [`${LOCK_SUPPLIER} for share`], locks: [{ ...SUPPLIER_LOCK, mode: "share" }] },
    {
      name: "for no key update, then update",
      statements: [`${LOCK_SUPPLIER} for no key update`, UPDATE_SUPPLIER],
      locks: [{ ...SUPPLIER_LOCK, mode: "no key update" }],
    },
    {
      name: "for update, then update in a savepoint",
      statements: [`${LOCK_SUPPLIER} for update`, "savepoint inner_step", UPDATE_SUPPLIER, "release inner_step"],
      locks: [{ ...SUPPLIER_LOCK, mode: "update" }],
    },
    {
      name: "for share, then for update in a savepoint",
      statements: [`${LOCK_SUPPLIER} for share`, "savepoint inner_step", `${LOCK_SUPPLIER} for update`, "release inner_step"],
      locks: [{ ...SUPPLIER_LOCK, mode: "update" }],
    },
    {
      name: "for share, then for update in a savepoint that is rolled back",
      statements: [`${LOCK_SUPPLIER} for share`, "savepoint inner_step", `${LOCK_SUPPLIER} for update`, "rollback to inner_step"],
      locks: [{ ...SUPPLIER_LOCK, mode: "share" }],
    },
    {
      name: "a row inserted, then locked",
      statements: [
        INSERT_SUPPLIER.replace(SUPPLIER_ID, UPLOAD_ID).replace("Acme", "Other"),
        `select from public.suppliers where id in ('${SUPPLIER_ID}', '${UPLOAD_ID}') for update`,
      ],
      locks: [{ ...SUPPLIER_LOCK, mode: "update" }],
    },
    {
      name: "an advisory lock",
      statements: ["select pg_advisory_xact_lock(7)"],
      locks: [{ kind: "advisory", key: "0:7:1", mode: "ExclusiveLock" }],
    },
  ])("locks lists $name", async ({ statements, locks }, { expect }) => {
    const db = await open();
    await sql.raw(INSERT_SUPPLIER).execute(db);
    await sql.raw("select parity.clear()").execute(db);

    const found = await runUndone({ db, statements, read: (trx) => readValue<TLock[]>(trx, "parity.locks()") });

    expect(found).toEqual(locks);
  });

  test("rows and locks can be read as a login role in a read only transaction", async () => {
    const db = await open();

    const found = await runUndone({
      db,
      statements: ["set transaction isolation level repeatable read, read only", "set local role authenticated"],
      read: (trx) => readValue<TLock[]>(trx, "parity.net_rows() || parity.locks()"),
    });

    expect(found).toEqual([]);
  });
});
