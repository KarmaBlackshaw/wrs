import { sql, type Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

export const addStockInsertFailure = async (db: Kysely<TDatabase>) => {
  await sql
    .raw("create function public.c_stock_failure() returns trigger language plpgsql as $$ begin raise exception 'planted stock failure'; end $$")
    .execute(db);

  await sql.raw("create trigger c_stock_failure before insert on public.stock_entries for each row execute function public.c_stock_failure()").execute(db);

  onTestFinished(async () => {
    await sql.raw("drop trigger if exists c_stock_failure on public.stock_entries").execute(db);
    await sql.raw("drop function if exists public.c_stock_failure()").execute(db);
  });
};
