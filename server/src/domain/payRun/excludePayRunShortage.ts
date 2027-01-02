import type { TCtx } from "../../lib/context/makeCtx.ts";
import { settlePayRunShortage, type TPayRunShortageArgs } from "./settlePayRunShortage.ts";

export const excludePayRunShortage = (ctx: TCtx, args: TPayRunShortageArgs) =>
  settlePayRunShortage(ctx, { ...args, toChanges: ({ runId, reason }) => ({ excluded_run_id: runId, exclusion_reason: reason }) });
