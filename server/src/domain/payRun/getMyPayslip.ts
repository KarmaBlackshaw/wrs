import type { TPayslip } from "@wrs/contract/payroll";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { payRunNotFound } from "../../lib/errors/payRunNotFound.ts";
import { selectPayLines } from "./selectPayLines.ts";
import { toPayLine } from "./toPayLine.ts";

export const getMyPayslip = async ({ trx, actor }: TCtx, { runId }: { runId: string | null }): Promise<TPayslip> => {
  if (runId == null) {
    throw invalidField("runId");
  }

  const run = await trx
    .selectFrom("pay_runs")
    .select(["frequency", "period_start as periodStart", "period_end as periodEnd", "status", "finalized_at as finalizedAt"])
    .where("id", "=", runId)
    .executeTakeFirst();

  if (!run) {
    throw payRunNotFound();
  }

  const { frequency, periodStart, periodEnd, status, finalizedAt } = run;

  if (status !== "finalized" || finalizedAt == null) {
    throw new DomainError({ statusCode: 404, code: "payroll.run_not_finalized", message: "The payslip is available once the run is finalized." });
  }

  const line = await selectPayLines(trx).where("l.run_id", "=", runId).where("l.employee_id", "=", actor.id).executeTakeFirst();

  if (!line) {
    throw new DomainError({ statusCode: 404, code: "not_found", message: "Payslip not found." });
  }

  return { ...toPayLine(line), frequency, periodStart, periodEnd, finalizedAt: finalizedAt.toISOString() };
};
