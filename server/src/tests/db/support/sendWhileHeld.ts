import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { holdTransaction } from "./holdTransaction.ts";
import { startTracked } from "./startTracked.ts";
import { waitForLockWait } from "./waitForLockWait.ts";

type TSendWhileHeldOptions<T> = { db: Kysely<TDatabase>; held: Awaited<ReturnType<typeof holdTransaction>>; send: () => Promise<T> };

export const sendWhileHeld = async <T>({ db, held, send }: TSendWhileHeldOptions<T>) => {
  const call = startTracked(send);
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  return { isWaiting, response };
};
