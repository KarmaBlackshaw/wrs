import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectPayPlans = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("pay_plans as pp")
    .innerJoin("employees as e", "e.id", "pp.employee_id")
    .select([
      "pp.id",
      "pp.employee_id as employeeId",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "pp.frequency",
      "pp.rate_basis as rateBasis",
      "pp.base_rate as baseRate",
      "pp.quota",
      "pp.incentive_per_container as incentivePerContainer",
      "pp.deduction_cap_pct as deductionCapPct",
      "pp.rest_weekday as restWeekday",
      "pp.pto_days_override as ptoDaysOverride",
      "pp.max_loan_amount_override as maxLoanAmountOverride",
      "pp.effective_from as effectiveFrom",
      "pp.effective_to as effectiveTo",
      "pp.created_at as createdAt",
      "pp.updated_at as updatedAt",
    ]);
