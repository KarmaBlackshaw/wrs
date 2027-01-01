import { sql, type Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

type TAddInsertGateOptions = { db: Kysely<TDatabase>; key: number };

export const addInsertGate = async ({ db, key }: TAddInsertGateOptions) => {
  await sql
    .raw(`create function public.a_insert_gate() returns trigger language plpgsql as $$ begin perform pg_advisory_xact_lock(${key}); return null; end $$`)
    .execute(db);

  await sql.raw("create trigger a_insert_gate after insert on public.file_objects for each row execute function public.a_insert_gate()").execute(db);

  onTestFinished(async () => {
    await sql.raw("drop trigger if exists a_insert_gate on public.file_objects").execute(db);
    await sql.raw("drop function if exists public.a_insert_gate()").execute(db);
  });
};
