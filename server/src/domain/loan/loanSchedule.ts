import type { TLoanMethod } from "@wrs/contract/loan";
import { sql, type Expression } from "kysely";

type TScheduleRow = { seq: number; principalPart: number; interestPart: number };

type TLoanTerms = {
  principal: Expression<number>;
  ratePct: Expression<number>;
  method: Expression<TLoanMethod | null>;
  termMonths: Expression<number | null>;
};

export const loanSchedule = ({ principal, ratePct, method, termMonths }: TLoanTerms) =>
  sql<TScheduleRow>`(select
      loan_schedule_month.i + 1 as "seq",
      case when loan_schedule_month.i = loan_schedule_term.months - 1
        then ${principal} - loan_schedule_term.part * loan_schedule_month.i
        else loan_schedule_term.part
      end as "principalPart",
      case when ${method} is null or ${termMonths} is null then 0
        else floor(
          case when ${method} = 'flat' then ${principal} else ${principal} - loan_schedule_term.part * loan_schedule_month.i end * ${ratePct} / 100 + 0.5
        )::integer
      end as "interestPart"
    from (
      select loan_schedule_count.months, ${principal} / loan_schedule_count.months as part
      from (select case when ${method} is null or ${termMonths} is null then 1 else ${termMonths} end as months) as loan_schedule_count
    ) as loan_schedule_term
    cross join generate_series(0, loan_schedule_term.months - 1) as loan_schedule_month (i))`;
