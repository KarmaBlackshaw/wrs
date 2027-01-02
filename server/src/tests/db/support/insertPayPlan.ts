import { randomUUID } from "node:crypto";
import type { TPayFrequency, TRateBasis } from "@wrs/contract/employee";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export type TInsertPayPlanOptions = {
  db: Kysely<TDatabase>;
  employeeId: string;
  id?: string;
  frequency?: TPayFrequency;
  rateBasis?: TRateBasis;
  baseRate?: number;
  quota?: number;
  incentivePerContainer?: number;
  deductionCapPct?: number;
  ptoDaysOverride?: number;
  effectiveFrom?: string;
  effectiveTo?: string;
  restWeekday?: number;
  maxLoanAmountOverride?: number;
};

export const insertPayPlan = async ({
  db,
  employeeId,
  id = randomUUID(),
  frequency = "weekly",
  rateBasis = "per_day",
  baseRate = 50_000,
  quota,
  incentivePerContainer,
  deductionCapPct,
  ptoDaysOverride,
  effectiveFrom = "2026-01-01",
  effectiveTo,
  restWeekday,
  maxLoanAmountOverride,
}: TInsertPayPlanOptions) => {
  await db
    .insertInto("pay_plans")
    .values({
      id,
      employee_id: employeeId,
      frequency,
      rate_basis: rateBasis,
      base_rate: baseRate,
      quota,
      incentive_per_container: incentivePerContainer,
      deduction_cap_pct: deductionCapPct,
      pto_days_override: ptoDaysOverride,
      effective_from: effectiveFrom,
      effective_to: effectiveTo,
      rest_weekday: restWeekday,
      max_loan_amount_override: maxLoanAmountOverride,
      created_at: "2026-01-01T00:00:00Z",
    })
    .execute();
};
