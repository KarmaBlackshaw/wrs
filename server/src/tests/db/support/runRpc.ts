import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { runInTransaction } from "../../../db/runInTransaction.ts";
import { rpcRegistry } from "../../../rpc/index.ts";

type TRunRpcOptions = { db: Kysely<TDatabase>; fn: TPortedRpcName; rawArgs: unknown; actorId: string; now?: Date };

export const runRpc = ({ db, fn, rawArgs, actorId, now }: TRunRpcOptions) =>
  runInTransaction({ db, kind: "write", run: (trx) => rpcRegistry[fn].run({ trx, rawArgs, actorId, workspace: "owner", now }) });
