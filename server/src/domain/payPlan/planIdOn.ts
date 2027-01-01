import { sql, type Expression } from "kysely";

export const planIdOn = ({ employeeId, date }: { employeeId: Expression<string>; date: Expression<string> }) =>
  sql<string | null>`(select plan_id_on_candidate.id from pay_plans as plan_id_on_candidate
    where plan_id_on_candidate.employee_id = ${employeeId} and plan_id_on_candidate.effective_from <= ${date}
      and (plan_id_on_candidate.effective_to is null or plan_id_on_candidate.effective_to >= ${date})
    order by plan_id_on_candidate.effective_from desc, plan_id_on_candidate.id desc limit 1)`;
