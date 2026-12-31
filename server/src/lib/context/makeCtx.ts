import type { TMe, TWorkspace } from "@wrs/contract/auth";
import type { TPermission } from "@wrs/contract/permission";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { readActor } from "../../domain/access/readActor.ts";
import { sessionExpired } from "../errors/sessionExpired.ts";

export type TActor = TMe & { isActive: boolean };

export type TCtx = {
  trx: Transaction<TDatabase>;
  actor: TActor;
  workspace?: TWorkspace;
  now: Date;
  serverNow: Date;
  can: (...permissions: [TPermission, ...TPermission[]]) => boolean;
};

export type TRpcCall = { trx: Transaction<TDatabase>; rawArgs: unknown; actorId?: string; workspace?: string; now?: Date };

export const makeCtx = async ({ trx, actorId, workspace, now }: Omit<TRpcCall, "rawArgs">): Promise<TCtx> => {
  const actor = actorId ? await readActor(trx, actorId) : undefined;

  if (!actor) {
    throw sessionExpired();
  }

  const { serverNow } = await trx.selectNoFrom(sql<Date>`now()::timestamptz(3)`.as("serverNow")).executeTakeFirstOrThrow();

  return {
    trx,
    actor,
    workspace: actor.workspaces.find((held) => held === workspace),
    now: now ?? serverNow,
    serverNow,
    can: (...permissions) => permissions.some((permission) => actor.permissions.includes(permission)),
  };
};
