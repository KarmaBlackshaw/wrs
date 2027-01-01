import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { makeCtx, type TCtx } from "../../../lib/context/makeCtx.ts";

type TRunHandlerOptions<T> = { db: Kysely<TDatabase>; actorId: string; run: (ctx: TCtx) => Promise<T>; workspace?: string; now?: Date };

export const runHandler = <T>({ db, actorId, run, workspace = "owner", now }: TRunHandlerOptions<T>) =>
  db
    .transaction()
    .setIsolationLevel("read committed")
    .execute(async (trx) => {
      const ctx = await makeCtx({ trx, actorId, workspace, now });
      const result = await run(ctx);

      return result;
    });
