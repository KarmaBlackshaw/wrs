import { sql, type Expression } from "kysely";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { planIdOn } from "../payPlan/planIdOn.ts";
import { settingAt } from "../setting/settingAt.ts";

type TPtoFullDaysOptions = { employeeId: Expression<string>; yearEnd: Expression<string>; now: Date };

export const ptoFullDays = ({ employeeId, yearEnd, now }: TPtoFullDaysOptions) => {
  const today = manilaDate(now);
  const planId = planIdOn({ employeeId, date: sql<string>`least(${today}, ${yearEnd})` });
  const settingMoment = sql<Date>`(case when ${today} < ${yearEnd} then ${now}::timestamptz else ${manilaDayStart(yearEnd)} end)`;

  return sql<number | null>`coalesce(
    (select pto_plan.pto_days_override from pay_plans as pto_plan where pto_plan.id = ${planId})::numeric,
    (${settingAt("pto.daysPerYear", settingMoment)} #>> '{}')::numeric
  )`;
};
