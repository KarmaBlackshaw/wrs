import { randomUUID } from "node:crypto";
import type { TPayAdjustmentBody } from "@wrs/contract/payroll";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { assertPayLine } from "./assertPayLine.ts";
import { lockDraftPayRun } from "./lockDraftPayRun.ts";
import { readPayRunDetail } from "./readPayRunDetail.ts";
import { recomputePayLine } from "./recomputePayLine.ts";

export const addPayAdjustment = async (ctx: TCtx, { id, readBody }: { id: string | null; readBody: () => TPayAdjustmentBody }) => {
  const { trx, actor, now } = ctx;

  if (id == null) {
    throw invalidField("id");
  }

  const { employeeId, amount, reason } = readBody();
  const run = await lockDraftPayRun(trx, id);
  await assertPayLine(trx, { runId: run.id, employeeId });

  await trx
    .insertInto("pay_line_adjustments")
    .values({ id: randomUUID(), run_id: run.id, employee_id: employeeId, amount, reason, created_by: actor.id, created_at: now })
    .execute();

  await recomputePayLine(ctx, { run, employeeId });

  return readPayRunDetail(trx, run.id);
};
