import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TRowDiff } from "../types.ts";

export const readNetRows = async (db: Kysely<TDatabase>): Promise<TRowDiff[]> => {
  const { rows } = await db.selectNoFrom(sql<TRowDiff[]>`parity.net_rows()`.as("rows")).executeTakeFirstOrThrow();

  return rows;
};
