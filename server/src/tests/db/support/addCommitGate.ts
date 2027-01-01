import { sql, type Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

type TAddCommitGateOptions = { db: Kysely<TDatabase>; key: number };

export const addCommitGate = async ({ db, key }: TAddCommitGateOptions) => {
  await sql
    .raw(`create function public.a_commit_gate() returns trigger language plpgsql as $$ begin perform pg_advisory_xact_lock(${key}); return null; end $$`)
    .execute(db);

  await sql
    .raw(
      "create constraint trigger a_commit_gate after insert on public.file_objects deferrable initially deferred for each row execute function public.a_commit_gate()"
    )
    .execute(db);

  onTestFinished(async () => {
    await sql.raw("drop trigger if exists a_commit_gate on public.file_objects").execute(db);
    await sql.raw("drop function if exists public.a_commit_gate()").execute(db);
  });
};
