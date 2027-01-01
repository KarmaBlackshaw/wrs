import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { loanNotFound } from "../../lib/errors/loanNotFound.ts";
import { selectDatedSchedule } from "./selectDatedSchedule.ts";

export const getLoanSchedule = async ({ trx, actor, now, can }: TCtx, { id }: { id: string | null }) => {
  const loan = await trx.selectFrom("loans").select(["id", "employee_id as employeeId"]).where("id", "=", id).executeTakeFirst();

  if (!loan) {
    throw loanNotFound();
  }

  if (!can("payroll.view") && loan.employeeId !== actor.id) {
    throw new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "This loan belongs to another employee." });
  }

  const stored = await trx
    .selectFrom("installments")
    .select(["loan_id as loanId", "seq", "due", "principal_part as principalPart", "interest_part as interestPart", "paid", "pay_run_id as payRunId"])
    .where("loan_id", "=", loan.id)
    .orderBy("seq")
    .execute();

  if (stored.length > 0) {
    return stored;
  }

  const preview = await selectDatedSchedule(trx, { loanId: loan.id, startsAt: now }).execute();

  return preview;
};
