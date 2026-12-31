import { RPC_KINDS, type TRpcKind } from "@wrs/contract/rpc/kinds";
import { sql } from "kysely";
import { expect, inject, test } from "vitest";
import { openDb } from "../db/support/openDb.ts";

type TApiFunction = { name: string; isVolatile: boolean };

const toKind = ({ name, isVolatile }: TApiFunction): TRpcKind => {
  if (name === "push_ops") {
    return "push";
  }

  if (!isVolatile) {
    return "read";
  }

  return /^(get|list|quote|preview)_/.test(name) ? "quote" : "write";
};

test("RPC_KINDS lists every api function of the old SQL with its kind", async () => {
  const db = openDb(inject("oracleUrl"));

  try {
    const { rows } = await sql<TApiFunction>`
      select p.proname as name, p.provolatile = 'v' as "isVolatile"
      from pg_proc p
      where p.pronamespace = 'api'::regnamespace
    `.execute(db);

    expect(RPC_KINDS).toEqual(Object.fromEntries(rows.map((row) => [row.name, toKind(row)])));
    expect(rows).toHaveLength(Object.keys(RPC_KINDS).length);
  } finally {
    await db.destroy();
  }
});
