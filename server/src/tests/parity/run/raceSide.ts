import { sql, type Kysely, type Transaction } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { diffMappedRows } from "../state/diffMappedRows.ts";
import { readMappedRows } from "../state/readMappedRows.ts";
import type { TRowDiff, TSequences } from "../types.ts";
import { performCall } from "./performCall.ts";
import { readNetRows } from "./readNetRows.ts";
import { setSequences } from "./setSequences.ts";
import type { TPerformedCall, TSideCall } from "./types.ts";
import { waitUntilBlocked } from "./waitUntilBlocked.ts";
import { withTransaction } from "./withTransaction.ts";

type TRaceSideOptions = { db: Kysely<TDatabase>; sequences: TSequences; first: TSideCall; second: TSideCall };
type TRacedSide = { hasWaited: boolean; first: TPerformedCall; second: TPerformedCall; rows: TRowDiff[]; mappedRows: TRowDiff[] };

const readPid = async (trx: Transaction<TDatabase>) => {
  const { pid } = await trx.selectNoFrom(sql<number>`pg_backend_pid()`.as("pid")).executeTakeFirstOrThrow();

  return pid;
};

export const raceSide = async ({ db, sequences, first, second }: TRaceSideOptions): Promise<TRacedSide> => {
  await setSequences({ db, sequences });
  const mappedBefore = first.hasMappedRows ? await readMappedRows(db) : undefined;

  const raced = await withTransaction({
    db,
    isReadOnly: first.isReadOnly,
    run: async (firstTrx) => {
      const firstPerformed = await performCall({ trx: firstTrx, call: first });
      const blockerPid = await readPid(firstTrx);

      const finished = await withTransaction({
        db,
        isReadOnly: second.isReadOnly,
        run: async (secondTrx) => {
          const pid = await readPid(secondTrx);
          let isDone = false;

          const perform = async () => {
            const [settled] = await Promise.allSettled([performCall({ trx: secondTrx, call: second })]);
            isDone = true;

            return settled;
          };

          const performing = perform();
          const hasWaited = await waitUntilBlocked({ db, pid, blockerPid, isDone: () => isDone });
          await firstTrx.commit().execute();
          const settled = await performing;

          if (settled.status === "rejected") {
            throw settled.reason;
          }

          await secondTrx.commit().execute();

          return { hasWaited, second: settled.value };
        },
      });

      return { ...finished, first: firstPerformed };
    },
  });

  const rows = await readNetRows(db);

  if (!mappedBefore) {
    return { ...raced, rows, mappedRows: [] };
  }

  const mappedAfter = await readMappedRows(db);

  return { ...raced, rows, mappedRows: diffMappedRows({ before: mappedBefore, after: mappedAfter }) };
};
