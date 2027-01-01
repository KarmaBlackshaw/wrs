import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { readAbsences } from "../absence/readAbsences.ts";
import { planIdOn } from "../payPlan/planIdOn.ts";
import { selectPayPlans } from "../payPlan/selectPayPlans.ts";
import { toPayPlan } from "../payPlan/toPayPlan.ts";
import { readEmployee } from "./readEmployee.ts";
import { readPtoBalance } from "./readPtoBalance.ts";

export const getEmployee = async (ctx: TCtx, { id }: { id: string | null }) => {
  const { trx, now } = ctx;
  const employee = await readEmployee(trx, id);

  const plans = await selectPayPlans(trx)
    .where("pp.employee_id", "=", employee.id)
    .orderBy("pp.effective_from", (order) => order.desc())
    .orderBy("pp.id", (order) => order.desc())
    .execute();
  const planHistory = plans.map(toPayPlan);

  const { currentPlanId } = await trx
    .selectNoFrom(planIdOn({ employeeId: sql.val(employee.id), date: manilaDate(now) }).as("currentPlanId"))
    .executeTakeFirstOrThrow();

  const pto = await readPtoBalance(ctx, employee);
  const absences = await readAbsences(trx, employee.id);

  return { ...employee, currentPlan: planHistory.find((plan) => plan.id === currentPlanId) ?? null, planHistory, pto, absences };
};
