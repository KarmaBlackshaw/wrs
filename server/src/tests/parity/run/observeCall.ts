import { sql, type Kysely, type Transaction } from "kysely";
import { DatabaseError } from "pg";
import type { TDatabase } from "../../../db/createDb.ts";
import { diffMappedRows } from "../state/diffMappedRows.ts";
import { isMappedSource } from "../state/isMappedSource.ts";
import { readMappedRows } from "../state/readMappedRows.ts";
import type { TLock, TRowDiff, TSequences } from "../types.ts";
import { performCall } from "./performCall.ts";
import { setSequences } from "./setSequences.ts";
import type { TObservedCall, TSideCall } from "./types.ts";
import { withTransaction } from "./withTransaction.ts";

type TObserveCallOptions = { db: Kysely<TDatabase>; sequences: TSequences; call: TSideCall; isLockRead: boolean };
type TEffects = { isAborted: boolean; rows: TRowDiff[]; locks: TLock[] };

const IN_FAILED_TRANSACTION = "25P02";

const readEffects = async ({ trx, isLockRead }: { trx: Transaction<TDatabase>; isLockRead: boolean }): Promise<TEffects> => {
  const locks = isLockRead ? sql<TLock[]>`parity.locks()` : sql<TLock[]>`'[]'::jsonb`;

  try {
    const effects = await trx.selectNoFrom([sql<TRowDiff[]>`parity.net_rows()`.as("rows"), locks.as("locks")]).executeTakeFirstOrThrow();

    return { isAborted: false, ...effects };
  } catch (error) {
    if (error instanceof DatabaseError && error.code === IN_FAILED_TRANSACTION) {
      return { isAborted: true, rows: [], locks: [] };
    }

    throw error;
  }
};

const readLeftovers = async (db: Kysely<TDatabase>) => {
  const leftovers = await db
    .selectNoFrom([sql<TRowDiff[]>`parity.net_rows()`.as("strayRows"), sql<string[]>`parity.session_locks()`.as("sessionLocks")])
    .executeTakeFirstOrThrow();

  return leftovers;
};

const readMappedAfter = async (trx: Transaction<TDatabase>) => {
  await sql`reset role`.execute(trx);
  const mappedRows = await readMappedRows(trx);

  return mappedRows;
};

export const observeCall = async ({ db, sequences, call, isLockRead }: TObserveCallOptions): Promise<TObservedCall> => {
  await setSequences({ db, sequences });

  const { failure, mappedAfter, ...seen } = await withTransaction({
    db,
    isReadOnly: call.isReadOnly,
    run: async (trx) => {
      const performed = await performCall({ trx, call });
      const effects = await readEffects({ trx, isLockRead: isLockRead && performed.outcome.kind === "ok" });
      const isMappedTouched = call.hasMappedRows && effects.rows.some(({ table }) => isMappedSource(table));
      const mappedAfter = isMappedTouched ? await readMappedAfter(trx) : undefined;

      return { ...performed, ...effects, mappedAfter };
    },
  });

  const { strayRows, sessionLocks } = await readLeftovers(db);
  const observation = { ...seen, strayRows };

  if (!mappedAfter) {
    return { observation, mappedRows: [], sessionLocks, failure };
  }

  const mappedBefore = await readMappedRows(db);

  return { observation, mappedRows: diffMappedRows({ before: mappedBefore, after: mappedAfter }), sessionLocks, failure };
};
