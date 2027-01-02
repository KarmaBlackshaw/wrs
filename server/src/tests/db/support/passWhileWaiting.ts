import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { holdTransaction } from "./holdTransaction.ts";
import { startTracked } from "./startTracked.ts";
import { waitForLockWait } from "./waitForLockWait.ts";

type TPassOptions<T> = {
  db: Kysely<TDatabase>;
  held: Awaited<ReturnType<typeof holdTransaction>>;
  waiting: () => Promise<T>;
  passing: () => Promise<T>;
};

export const passWhileWaiting = async <T>({ db, held, waiting, passing }: TPassOptions<T>) => {
  const waitingCall = startTracked(waiting);
  const isWaiting = await waitForLockWait({ db, isSettled: waitingCall.isSettled });
  const passingCall = startTracked(passing);
  const isPassingBlocked = await waitForLockWait({ db, isSettled: passingCall.isSettled, waiters: 2 });
  await held.commit().execute();
  const responses = await Promise.all([waitingCall.result, passingCall.result]);

  return { isWaiting, isPassingBlocked, responses };
};
