import type { TPayRunCreate } from "@wrs/contract/payroll";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { createPayRun } from "../../../domain/payRun/createPayRun.ts";
import { finalizePayRun } from "../../../domain/payRun/finalizePayRun.ts";
import { getPayRun } from "../../../domain/payRun/getPayRun.ts";
import { listPayRuns } from "../../../domain/payRun/listPayRuns.ts";
import { recomputePayRun } from "../../../domain/payRun/recomputePayRun.ts";
import type { TCtx } from "../../../lib/context/makeCtx.ts";
import { runHandler } from "./runHandler.ts";

type TPayRunCallsOptions = { db: Kysely<TDatabase>; actorId: string; now: string };

export const toPayRunCalls = ({ db, actorId, now }: TPayRunCallsOptions) => {
  const send = <T>(run: (ctx: TCtx) => Promise<T>) => runHandler({ db, actorId, now: new Date(now), run });

  return {
    create: (body: TPayRunCreate) => send((ctx) => createPayRun(ctx, { body })),
    recompute: (id: string | null) => send((ctx) => recomputePayRun(ctx, { id })),
    finalize: (id: string | null) => send((ctx) => finalizePayRun(ctx, { id })),
    get: (id: string | null) => send((ctx) => getPayRun(ctx, { id })),
    list: () => send((ctx) => listPayRuns(ctx)),
  };
};
