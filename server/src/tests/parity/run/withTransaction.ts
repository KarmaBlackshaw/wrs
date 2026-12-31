import type { ControlledTransaction, Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TWithTransactionOptions<T> = { db: Kysely<TDatabase>; isReadOnly: boolean; run: (trx: ControlledTransaction<TDatabase>) => Promise<T> };

export const withTransaction = async <T>({ db, isReadOnly, run }: TWithTransactionOptions<T>): Promise<T> => {
  const builder = isReadOnly ? db.startTransaction().setIsolationLevel("repeatable read").setAccessMode("read only") : db.startTransaction();
  const trx = await builder.execute();

  try {
    const result = await run(trx);

    return result;
  } finally {
    if (!trx.isCommitted && !trx.isRolledBack) {
      await trx.rollback().execute();
    }
  }
};
