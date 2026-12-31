import type { TRpcKind } from "@wrs/contract/rpc/kinds";
import type { Kysely, Transaction } from "kysely";
import type { TDatabase } from "./createDb.ts";

type TRunInTransactionOptions<T> = { db: Kysely<TDatabase>; kind: TRpcKind; run: (trx: Transaction<TDatabase>) => Promise<T> };

export const runInTransaction = <T>({ db, kind, run }: TRunInTransactionOptions<T>) => {
  if (kind === "read") {
    return db.transaction().setIsolationLevel("repeatable read").setAccessMode("read only").execute(run);
  }

  return db.transaction().setIsolationLevel("read committed").execute(run);
};
