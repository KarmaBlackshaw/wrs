import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readPayTables = async (db: Kysely<TDatabase>) => {
  const runs = await db.selectFrom("pay_runs").selectAll().orderBy("id").execute();
  const lines = await db.selectFrom("pay_lines").selectAll().orderBy("run_id").orderBy("employee_id").execute();
  const adjustments = await db.selectFrom("pay_line_adjustments").selectAll().orderBy("id").execute();
  const shortages = await db.selectFrom("shortages").selectAll().orderBy("id").execute();

  return { runs, lines, adjustments, shortages };
};
