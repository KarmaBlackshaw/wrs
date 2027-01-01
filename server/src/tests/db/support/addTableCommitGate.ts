import { sql, type Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

type TAddTableCommitGateOptions = {
  db: Kysely<TDatabase>;
  key: number;
  table: "receipts" | "receipt_businesses" | "receipt_categories" | "receipt_tags";
  event: "insert" | "update" | "delete";
};

export const addTableCommitGate = async ({ db, key, table, event }: TAddTableCommitGateOptions) => {
  await sql
    .raw(`create function public.a_table_gate() returns trigger language plpgsql as $$ begin perform pg_advisory_xact_lock(${key}); return null; end $$`)
    .execute(db);

  await sql
    .raw(
      `create constraint trigger a_table_gate after ${event} on public.${table} deferrable initially deferred for each row execute function public.a_table_gate()`
    )
    .execute(db);

  onTestFinished(async () => {
    await sql.raw(`drop trigger if exists a_table_gate on public.${table}`).execute(db);
    await sql.raw("drop function if exists public.a_table_gate()").execute(db);
  });
};
