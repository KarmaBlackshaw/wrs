import type { TPayLineDeductionKind } from "@wrs/contract/payroll";
import { expressionBuilder, sql, type Expression } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import type { TPayPeriod } from "./TPayPeriod.ts";

type TDebtsDueOptions = TPayPeriod & { employeeId: Expression<string>; runId: string };

export const debtsDue = ({ employeeId, runId, periodStart, periodEnd }: TDebtsDueOptions) => {
  const eb = expressionBuilder<TDatabase, never>();

  const previousLine = eb
    .selectFrom("pay_lines as debt_line")
    .innerJoin("pay_runs as debt_run", "debt_run.id", "debt_line.run_id")
    .select(["debt_line.carried_over as amount", "debt_run.period_end as endedOn"])
    .where("debt_line.employee_id", "=", employeeId)
    .where("debt_run.status", "=", "finalized")
    .where("debt_run.period_end", "<", periodStart)
    .orderBy("debt_run.period_end", "desc")
    .orderBy("debt_run.id", "desc")
    .limit(1);

  const carryOver = eb
    .selectFrom(previousLine.as("debt_previous"))
    .select(({ ref }) => [
      sql<TPayLineDeductionKind>`'carry_over'::text`.as("kind"),
      "debt_previous.amount",
      sql<string | null>`null::uuid`.as("refId"),
      sql<string>`'From previous run'::text`.as("note"),
      sql<number>`0`.as("rank"),
      manilaDayStart(ref("debt_previous.endedOn")).as("at"),
      sql<number>`0`.as("seq"),
    ])
    .where("debt_previous.amount", ">", 0);

  const installments = eb
    .selectFrom("installments as debt_installment")
    .innerJoin("loans as debt_loan", "debt_loan.id", "debt_installment.loan_id")
    .select(({ ref, selectFrom }) => [
      sql<TPayLineDeductionKind>`${ref("debt_loan.type")}::text`.as("kind"),
      sql<number>`${ref("debt_installment.principal_part")} + ${ref("debt_installment.interest_part")}`.as("amount"),
      sql<string | null>`${ref("debt_installment.loan_id")}`.as("refId"),
      sql<string>`case ${ref("debt_loan.type")}
        when 'advance' then 'Advance'
        else 'Installment ' || ${ref("debt_installment.seq")} || ' of ' || ${selectFrom("installments as debt_sibling")
          .select((inner) => inner.fn.countAll().as("count"))
          .whereRef("debt_sibling.loan_id", "=", "debt_installment.loan_id")}
      end`.as("note"),
      sql<number>`case ${ref("debt_loan.type")} when 'advance' then 1 else 2 end`.as("rank"),
      manilaDayStart(ref("debt_installment.due")).as("at"),
      "debt_installment.seq",
    ])
    .where("debt_loan.employee_id", "=", employeeId)
    .where("debt_loan.status", "=", "released")
    .where("debt_installment.paid", "=", false)
    .where("debt_installment.due", "<=", periodEnd);

  const shortages = eb
    .selectFrom("shortages as debt_shortage")
    .select(({ ref }) => {
      const createdOn = manilaDate(ref("debt_shortage.created_at"));

      return [
        sql<TPayLineDeductionKind>`'shortage'::text`.as("kind"),
        "debt_shortage.cash as amount",
        sql<string | null>`${ref("debt_shortage.id")}`.as("refId"),
        sql<string>`case ${ref("debt_shortage.source")} when 'trip' then 'Trip' when 'drawer' then 'Drawer' else ${ref("debt_shortage.source")}::text end
          || ' · ' || extract(day from ${createdOn})::integer || ' '
          || (array['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'])[extract(month from ${createdOn})::integer]`.as(
          "note"
        ),
        sql<number>`3`.as("rank"),
        "debt_shortage.created_at as at",
        sql<number>`0`.as("seq"),
      ];
    })
    .where("debt_shortage.employee_id", "=", employeeId)
    .where("debt_shortage.deducted_run_id", "is", null)
    .where("debt_shortage.dismissed_at", "is", null)
    .where((inner) => inner.or([inner("debt_shortage.excluded_run_id", "is", null), inner("debt_shortage.excluded_run_id", "<>", runId)]));

  return jsonArrayFrom(
    eb
      .selectFrom(carryOver.unionAll(installments).unionAll(shortages).as("debt"))
      .select(["debt.kind", "debt.amount", "debt.refId", "debt.note"])
      .orderBy("debt.rank")
      .orderBy("debt.at")
      .orderBy("debt.refId")
      .orderBy("debt.seq")
  );
};
