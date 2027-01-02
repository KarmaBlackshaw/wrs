import type { TCtx } from "../../lib/context/makeCtx.ts";
import { settlePayRunShortage, type TPayRunShortageArgs } from "./settlePayRunShortage.ts";

export const dismissPayRunShortage = (ctx: TCtx, args: TPayRunShortageArgs) =>
  settlePayRunShortage(ctx, {
    ...args,
    toChanges: ({ reason }) => ({ dismissed_at: ctx.now, dismiss_reason: reason, dismissed_by: ctx.actor.id }),
  });
