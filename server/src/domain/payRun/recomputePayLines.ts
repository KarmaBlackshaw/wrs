import type { TCtx } from "../../lib/context/makeCtx.ts";
import type { TLockedPayRun } from "./lockDraftPayRun.ts";
import { readPayEmployeeIds } from "./readPayEmployeeIds.ts";
import { recomputePayLine } from "./recomputePayLine.ts";

export const recomputePayLines = async (ctx: Pick<TCtx, "trx" | "now">, run: TLockedPayRun) => {
  const employeeIds = await readPayEmployeeIds(ctx.trx, run);

  for (const employeeId of employeeIds) {
    await recomputePayLine(ctx, { run, employeeId });
  }
};
