import { setTimeout as sleep } from "node:timers/promises";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const POLL_INTERVAL_MS = 5;

type TWaitOptions = { db: Kysely<TDatabase>; isSettled: () => boolean; waiters?: number };

export const waitForLockWait = async ({ db, isSettled, waiters = 1 }: TWaitOptions) => {
  while (!isSettled()) {
    const { rows } = await sql`
      select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'
    `.execute(db);

    if (rows.length >= waiters) {
      return true;
    }

    await sleep(POLL_INTERVAL_MS);
  }

  return false;
};
