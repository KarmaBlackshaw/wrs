import type { TMeSummary } from "@wrs/contract/me";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPtoBalance } from "../employee/readPtoBalance.ts";
import { selectLoans } from "../loan/selectLoans.ts";
import { toLoan } from "../loan/toLoan.ts";

export const getMeSummary = async (ctx: TCtx): Promise<TMeSummary> => {
  const { trx, actor } = ctx;

  const payslips = await trx
    .selectFrom("pay_lines as l")
    .innerJoin("pay_runs as r", "r.id", "l.run_id")
    .select(["l.run_id as runId", "r.period_start as periodStart", "r.period_end as periodEnd", "l.net"])
    .where("l.employee_id", "=", actor.id)
    .where("r.status", "=", "finalized")
    .orderBy("r.period_end", "desc")
    .orderBy("r.id", "desc")
    .execute();

  const loans = await selectLoans(trx).where("l.employee_id", "=", actor.id).orderBy("l.created_at", "desc").orderBy("l.id", "desc").execute();

  const { hireDate } = await trx.selectFrom("employees").select("hire_date as hireDate").where("id", "=", actor.id).executeTakeFirstOrThrow();
  const pto = await readPtoBalance(ctx, { id: actor.id, hireDate });

  return { payslips, loans: loans.map(toLoan), pto };
};
