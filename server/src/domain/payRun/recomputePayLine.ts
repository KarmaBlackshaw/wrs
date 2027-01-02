import type { TCtx } from "../../lib/context/makeCtx.ts";
import { computePayLine } from "./computePayLine.ts";
import type { TLockedPayRun } from "./lockDraftPayRun.ts";
import { readPayLineFigures } from "./readPayLineFigures.ts";
import { savePayLine } from "./savePayLine.ts";

export const recomputePayLine = async (ctx: Pick<TCtx, "trx" | "now">, { run, employeeId }: { run: TLockedPayRun; employeeId: string }) => {
  const figures = await readPayLineFigures(ctx, { run, employeeId });
  await savePayLine(ctx.trx, { runId: run.id, employeeId, line: computePayLine(figures) });
};
