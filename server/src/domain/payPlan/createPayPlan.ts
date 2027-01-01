import { randomUUID } from "node:crypto";
import type { TPayPlanCreate } from "@wrs/contract/employee";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { lockEmployee } from "../employee/lockEmployee.ts";
import { selectPayPlans } from "./selectPayPlans.ts";
import { toPayPlan } from "./toPayPlan.ts";

export const createPayPlan = async ({ trx, now }: TCtx, { employee_id: requestedId, body }: { employee_id: string | null; body: TPayPlanCreate }) => {
  const employeeId = await lockEmployee(trx, requestedId);

  const latest = await trx
    .selectFrom("pay_plans")
    .select(["id", "effective_from as effectiveFrom", "effective_to as effectiveTo"])
    .where("employee_id", "=", employeeId)
    .orderBy("effective_from", (order) => order.desc())
    .orderBy("id", (order) => order.desc())
    .limit(1)
    .executeTakeFirst();

  if (latest && latest.effectiveFrom >= body.effectiveFrom) {
    throw new DomainError({
      statusCode: 409,
      code: "conflict",
      message: "A pay plan already starts on or after this date.",
      details: { effectiveFrom: latest.effectiveFrom },
    });
  }

  if (latest && latest.effectiveTo == null) {
    await trx
      .updateTable("pay_plans")
      .set({ effective_to: sql<string>`${body.effectiveFrom}::date - 1` })
      .where("id", "=", latest.id)
      .execute();
  }

  const id = randomUUID();

  await trx
    .insertInto("pay_plans")
    .values({
      id,
      employee_id: employeeId,
      created_at: now,
      frequency: body.frequency,
      rate_basis: body.rateBasis,
      base_rate: body.baseRate,
      quota: body.quota ?? null,
      incentive_per_container: body.incentivePerContainer ?? null,
      deduction_cap_pct: body.deductionCapPct ?? null,
      rest_weekday: body.restWeekday ?? null,
      pto_days_override: body.ptoDaysOverride ?? null,
      max_loan_amount_override: body.maxLoanAmountOverride ?? null,
      effective_from: body.effectiveFrom,
    })
    .execute();

  const plan = await selectPayPlans(trx).where("pp.id", "=", id).executeTakeFirstOrThrow();

  return toPayPlan(plan);
};
