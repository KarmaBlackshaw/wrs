import type { Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

export const holdTransaction = async (db: Kysely<TDatabase>) => {
  const held = await db.startTransaction().setIsolationLevel("read committed").execute();

  onTestFinished(async () => {
    if (!held.isCommitted && !held.isRolledBack) {
      await held.rollback().execute();
    }
  });

  return held;
};
