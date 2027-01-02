import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockDraftPayRun } from "./lockDraftPayRun.ts";
import { readPayRunDetail } from "./readPayRunDetail.ts";
import { recomputePayLines } from "./recomputePayLines.ts";

export const recomputePayRun = async (ctx: TCtx, { id }: { id: string | null }) => {
  const run = await lockDraftPayRun(ctx.trx, id);
  await recomputePayLines(ctx, run);

  return readPayRunDetail(ctx.trx, run.id);
};
