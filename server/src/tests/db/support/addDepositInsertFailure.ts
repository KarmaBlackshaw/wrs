import { sql, type Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

export const addDepositInsertFailure = async (db: Kysely<TDatabase>) => {
  await sql
    .raw("create function public.c_deposit_failure() returns trigger language plpgsql as $$ begin raise exception 'planted deposit failure'; end $$")
    .execute(db);

  await sql
    .raw("create trigger c_deposit_failure before insert on public.deposit_entries for each row execute function public.c_deposit_failure()")
    .execute(db);

  onTestFinished(async () => {
    await sql.raw("drop trigger if exists c_deposit_failure on public.deposit_entries").execute(db);
    await sql.raw("drop function if exists public.c_deposit_failure()").execute(db);
  });
};
