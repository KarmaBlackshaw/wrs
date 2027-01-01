import { sql, type Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

export const addCommitFailureOnce = async (db: Kysely<TDatabase>) => {
  await sql.raw("create sequence public.test_commit_failures").execute(db);

  await sql
    .raw(
      "create function public.b_commit_failure() returns trigger language plpgsql as $$ begin if nextval('public.test_commit_failures') = 1 then raise exception 'planted commit failure'; end if; return null; end $$"
    )
    .execute(db);

  await sql
    .raw(
      "create constraint trigger b_commit_failure after insert on public.file_objects deferrable initially deferred for each row execute function public.b_commit_failure()"
    )
    .execute(db);

  onTestFinished(async () => {
    await sql.raw("drop trigger if exists b_commit_failure on public.file_objects").execute(db);
    await sql.raw("drop function if exists public.b_commit_failure()").execute(db);
    await sql.raw("drop sequence if exists public.test_commit_failures").execute(db);
  });
};
