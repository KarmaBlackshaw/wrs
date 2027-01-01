import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { holdTransaction } from "./holdTransaction.ts";
import { startTracked } from "./startTracked.ts";
import { waitForLockWait } from "./waitForLockWait.ts";

type TSendOptions<T> = {
  db: Kysely<TDatabase>;
  held: Awaited<ReturnType<typeof holdTransaction>>;
  first: () => Promise<T>;
  second: () => Promise<T>;
};

export const sendTwoWhileHeld = async <T>({ db, held, first, second }: TSendOptions<T>) => {
  const firstCall = startTracked(first);
  const isFirstWaiting = await waitForLockWait({ db, isSettled: firstCall.isSettled });
  const secondCall = startTracked(second);
  const areBothWaiting = await waitForLockWait({ db, isSettled: () => firstCall.isSettled() || secondCall.isSettled(), waiters: 2 });
  await held.commit().execute();
  const responses = await Promise.all([firstCall.result, secondCall.result]);

  return { areWaiting: [isFirstWaiting, areBothWaiting], responses };
};
