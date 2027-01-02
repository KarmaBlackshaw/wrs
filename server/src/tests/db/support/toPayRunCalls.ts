import type { TPayAdjustmentBody, TPayLineDaysBody, TPayRunCreate, TShortageDismissBody, TShortageExcludeBody } from "@wrs/contract/payroll";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { addPayAdjustment } from "../../../domain/payRun/addPayAdjustment.ts";
import { createPayRun } from "../../../domain/payRun/createPayRun.ts";
import { dismissPayRunShortage } from "../../../domain/payRun/dismissPayRunShortage.ts";
import { excludePayRunShortage } from "../../../domain/payRun/excludePayRunShortage.ts";
import { finalizePayRun } from "../../../domain/payRun/finalizePayRun.ts";
import { getPayRun } from "../../../domain/payRun/getPayRun.ts";
import { listPayRuns } from "../../../domain/payRun/listPayRuns.ts";
import { recomputePayRun } from "../../../domain/payRun/recomputePayRun.ts";
import { updatePayLineDays } from "../../../domain/payRun/updatePayLineDays.ts";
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
    addAdjustment: (id: string | null, body: TPayAdjustmentBody) => send((ctx) => addPayAdjustment(ctx, { id, readBody: () => body })),
    updateDays: ({ id, employeeId, body }: { id: string | null; employeeId: string | null; body: TPayLineDaysBody }) =>
      send((ctx) => updatePayLineDays(ctx, { id, employeeId, readBody: () => body })),
    exclude: ({ id, shortageId, body }: { id: string | null; shortageId: string | null; body: TShortageExcludeBody }) =>
      send((ctx) => excludePayRunShortage(ctx, { id, shortageId, readBody: () => body })),
    dismiss: ({ id, shortageId, body }: { id: string | null; shortageId: string | null; body: TShortageDismissBody }) =>
      send((ctx) => dismissPayRunShortage(ctx, { id, shortageId, readBody: () => body })),
  };
};
