import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { countRows } from "./countRows.ts";

const TABLES = ["walk_in_sales", "walk_in_sale_lines", "deposit_entries", "container_movements", "stock_entries"];

export const countCounterRows = async (db: Kysely<TDatabase>) => {
  const counts: Record<string, number | undefined> = {};

  for (const table of TABLES) {
    counts[table] = await countRows({ db, query: `select 1 from public.${table}` });
  }

  return counts;
};
