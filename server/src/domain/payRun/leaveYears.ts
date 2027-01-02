import { sql, type Expression } from "kysely";
import { ptoFullDays } from "../employee/ptoFullDays.ts";
import { workingDays } from "../payPlan/workingDays.ts";
import type { TPayPeriod } from "./TPayPeriod.ts";

type TLeaveYearsOptions = TPayPeriod & { employeeId: Expression<string>; now: Date };
type TLeaveYear = { year: number; fullDays: number | null; throughPeriod: number; inPeriod: number };

export const leaveYears = ({ employeeId, periodStart, periodEnd, now }: TLeaveYearsOptions) => {
  const to = sql<string>`least(leave_absence."to", leave_span.counts_to)`;
  const throughPeriod = workingDays({ employeeId, from: sql<string>`greatest(leave_absence."from", leave_span.year_start)`, to });
  const inPeriod = workingDays({ employeeId, from: sql<string>`greatest(leave_absence."from", leave_span.counts_from)`, to });

  return sql<TLeaveYear[]>`(
    select jsonb_agg(
      jsonb_build_object(
        'year', leave_number.year,
        'fullDays', ${ptoFullDays({ employeeId, yearEnd: sql.ref("leave_span.year_end"), now })},
        'throughPeriod', leave_taken.through_period,
        'inPeriod', leave_taken.in_period
      )
      order by leave_number.year
    )
    from generate_series(extract(year from ${periodStart}::date)::integer, extract(year from ${periodEnd}::date)::integer) as leave_number (year)
    cross join lateral (
      select
        make_date(leave_number.year, 1, 1) as year_start,
        make_date(leave_number.year, 12, 31) as year_end,
        greatest(${periodStart}::date, make_date(leave_number.year, 1, 1)) as counts_from,
        least(${periodEnd}::date, make_date(leave_number.year, 12, 31)) as counts_to
    ) as leave_span
    cross join lateral (
      select coalesce(sum(${throughPeriod}), 0)::integer as through_period, coalesce(sum(${inPeriod}), 0)::integer as in_period
      from absences as leave_absence
      where leave_absence.employee_id = ${employeeId}
        and leave_absence."from" <= leave_span.counts_to
        and leave_absence."to" >= leave_span.year_start
    ) as leave_taken
  )`;
};
