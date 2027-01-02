import type { TPayLineDeductionKind } from "@wrs/contract/payroll";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockDraftPayRun } from "./lockDraftPayRun.ts";
import { readPayLines } from "./readPayLines.ts";
import { readPayRunDetail } from "./readPayRunDetail.ts";
import { recomputePayLines } from "./recomputePayLines.ts";

export const finalizePayRun = async (ctx: TCtx, { id }: { id: string | null }) => {
  const { trx, actor, now } = ctx;
  const run = await lockDraftPayRun(trx, id);
  await recomputePayLines(ctx, run);

  const lines = await readPayLines(trx, run.id);
  const deductions = lines.flatMap((line) => line.deductions);

  const toRefIds = (kinds: readonly TPayLineDeductionKind[]) => [
    ...new Set(deductions.flatMap(({ kind, refId }) => (kinds.includes(kind) && refId != null ? [refId] : []))),
  ];

  const shortageIds = toRefIds(["shortage"]);
  const loanIds = toRefIds(["advance", "loan"]);

  if (shortageIds.length > 0) {
    await trx.updateTable("shortages").set({ deducted_run_id: run.id }).where("id", "in", shortageIds).where("deducted_run_id", "is", null).execute();
  }

  if (loanIds.length > 0) {
    await trx
      .updateTable("installments")
      .set({ paid: true, pay_run_id: run.id })
      .where("loan_id", "in", loanIds)
      .where("paid", "=", false)
      .where("due", "<=", run.periodEnd)
      .execute();

    await trx
      .updateTable("loans as l")
      .set({ status: "paid" })
      .where("l.id", "in", loanIds)
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom("installments as i").select("i.loan_id").whereRef("i.loan_id", "=", "l.id").where("i.paid", "=", false)))
      )
      .execute();
  }

  await trx.updateTable("pay_runs").set({ status: "finalized", finalized_by: actor.id, finalized_at: now }).where("id", "=", run.id).execute();

  return readPayRunDetail(trx, run.id);
};
