import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { countRows } from "./countRows.ts";

const TABLES = ["trips", "trip_lines", "container_movements", "shortages"];

export const countTripRows = async (db: Kysely<TDatabase>) => {
  const counts: Record<string, number | undefined> = {};

  for (const table of TABLES) {
    counts[table] = await countRows({ db, query: `select 1 from public.${table}` });
  }

  return counts;
};
