import type { TPayLineDaysBody } from "@wrs/contract/payroll";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { assertPayLine } from "./assertPayLine.ts";
import { computePayLine } from "./computePayLine.ts";
import { lockDraftPayRun } from "./lockDraftPayRun.ts";
import { readPayLineFigures } from "./readPayLineFigures.ts";
import { readPayRunDetail } from "./readPayRunDetail.ts";
import { savePayLine } from "./savePayLine.ts";

type TPayLineDaysArgs = { id: string | null; employeeId: string | null; readBody: () => TPayLineDaysBody };

export const updatePayLineDays = async (ctx: TCtx, { id, employeeId, readBody }: TPayLineDaysArgs) => {
  const { trx } = ctx;

  if (id == null) {
    throw invalidField("id");
  }

  if (employeeId == null) {
    throw invalidField("employeeId");
  }

  const { daysWorked } = readBody();
  const run = await lockDraftPayRun(trx, id);
  await assertPayLine(trx, { runId: run.id, employeeId });

  const figures = await readPayLineFigures(ctx, { run, employeeId });
  await savePayLine(trx, { runId: run.id, employeeId, line: computePayLine({ ...figures, daysOverride: daysWorked }) });

  return readPayRunDetail(trx, run.id);
};
