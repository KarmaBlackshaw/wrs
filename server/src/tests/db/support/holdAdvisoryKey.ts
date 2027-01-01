import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "./holdTransaction.ts";

type THoldAdvisoryKeyOptions = { db: Kysely<TDatabase>; key: number };

export const holdAdvisoryKey = async ({ db, key }: THoldAdvisoryKeyOptions) => {
  const held = await holdTransaction(db);
  await sql`select pg_advisory_xact_lock(${key})`.execute(held);

  return held;
};
