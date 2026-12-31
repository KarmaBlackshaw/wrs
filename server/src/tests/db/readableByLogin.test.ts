import { randomUUID } from "node:crypto";
import { sql, type Kysely } from "kysely";
import { expect, inject, onTestFinished, test } from "vitest";
import type { TDatabase } from "../../db/createDb.ts";
import { buildDatabase } from "../../db/local/buildDatabase.ts";
import { copyRows } from "../../db/local/copyRows.ts";
import { fillEmptyTables } from "./support/fillEmptyTables.ts";
import { listTables } from "./support/listTables.ts";
import { openDb } from "./support/openDb.ts";
import { toOwnDatabaseUrl } from "./support/toOwnDatabaseUrl.ts";

const findUnreadableTables = async ({ db, tables }: { db: Kysely<TDatabase>; tables: string[] }) => {
  const unreadable: string[] = [];

  for (const table of tables) {
    const { rows } = await sql`select 1 from ${sql.table(`public.${table}`)} limit 1`.execute(db);

    if (rows.length === 0) {
      unreadable.push(table);
    }
  }

  return unreadable;
};

test("a login that owns nothing reads a row from every table, unless row level security is on", async () => {
  const url = toOwnDatabaseUrl(inject("nodeUrl"));
  await buildDatabase(url);
  const owner = openDb(url);
  onTestFinished(() => owner.destroy());
  const oracle = openDb(inject("oracleUrl"));
  onTestFinished(() => oracle.destroy());
  await copyRows({ from: oracle, to: owner });
  await fillEmptyTables(owner);

  const role = `reader_${randomUUID().replaceAll("-", "")}`;
  const password = randomUUID();
  await sql`create role ${sql.id(role)} login password ${sql.lit(password)}`.execute(owner);
  await sql`grant usage on schema public to ${sql.id(role)}`.execute(owner);
  await sql`grant select on all tables in schema public to ${sql.id(role)}`.execute(owner);
  const roleUrl = new URL(url);
  roleUrl.username = role;
  roleUrl.password = password;
  const reader = openDb(roleUrl.href);

  try {
    const { rows: logins } = await sql`select current_user as name`.execute(reader);
    const tables = await listTables({ db: owner, schema: "public" });
    const unreadable = await findUnreadableTables({ db: reader, tables });
    await sql`alter table public.roles enable row level security`.execute(owner);
    const unreadableWithRowSecurity = await findUnreadableTables({ db: reader, tables });

    expect(logins).toEqual([{ name: role }]);
    expect(tables).toHaveLength(64);
    expect(unreadable).toEqual([]);
    expect(unreadableWithRowSecurity).toEqual(["roles"]);
  } finally {
    await reader.destroy();
    await sql`drop owned by ${sql.id(role)}`.execute(owner);
    await sql`drop role ${sql.id(role)}`.execute(owner);
  }
});
