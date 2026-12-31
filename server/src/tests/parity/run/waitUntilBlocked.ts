import { setTimeout } from "node:timers/promises";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TWaitUntilBlockedOptions = { db: Kysely<TDatabase>; pid: number; blockerPid: number; isDone: () => boolean };

const POLL_INTERVAL_MS = 5;

export const waitUntilBlocked = async ({ db, pid, blockerPid, isDone }: TWaitUntilBlockedOptions): Promise<boolean> => {
  while (!isDone()) {
    const { isBlocked } = await db.selectNoFrom(sql<boolean>`${blockerPid}::int = any(pg_blocking_pids(${pid}))`.as("isBlocked")).executeTakeFirstOrThrow();

    if (isBlocked) {
      return true;
    }

    await setTimeout(POLL_INTERVAL_MS);
  }

  return false;
};
