import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { runInTransaction } from "../../../db/runInTransaction.ts";
import { rpcRegistry } from "../../../rpc/index.ts";

type TRunRpcInZoneOptions = { db: Kysely<TDatabase>; fn: TPortedRpcName; rawArgs: unknown; actorId: string; zone: string };

export const runRpcInZone = ({ db, fn, rawArgs, actorId, zone }: TRunRpcInZoneOptions) =>
  runInTransaction({
    db,
    kind: "read",
    run: async (trx) => {
      await sql`set local time zone ${sql.lit(zone)}`.execute(trx);
      const result = await rpcRegistry[fn].run({ trx, rawArgs, actorId, workspace: "owner" });

      return result;
    },
  });
