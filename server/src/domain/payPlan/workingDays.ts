import { sql, type Expression } from "kysely";
import { planIdOn } from "./planIdOn.ts";

type TWorkingDaysOptions = { employeeId: Expression<string>; from: Expression<string>; to: Expression<string> };

export const workingDays = ({ employeeId, from, to }: TWorkingDaysOptions) =>
  sql<number>`(select count(*)::integer
    from generate_series(${from}::timestamp, ${to}::timestamp, interval '1 day') as working_days_series (working_days_at)
    left join pay_plans as working_days_plan
      on working_days_plan.id = ${planIdOn({ employeeId, date: sql<string>`working_days_series.working_days_at::date` })}
    where working_days_plan.rest_weekday is distinct from extract(dow from working_days_series.working_days_at)::smallint)`;
