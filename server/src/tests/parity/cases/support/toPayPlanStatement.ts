import type { TPayFrequency, TRateBasis } from "@wrs/contract/employee";
import { SETUP_TIME } from "./setupTime.ts";

export type TPayPlanSetup = {
  n: number;
  employeeId: string;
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

export const toPayPlanStatement = ({
  n,
  employeeId,
  frequency = "weekly",
  rateBasis = "per_day",
  baseRate = 40_000,
  quota,
  incentivePerContainer,
  deductionCapPct,
  ptoDaysOverride,
  effectiveFrom = "2026-01-01",
  effectiveTo,
  restWeekday,
  maxLoanAmountOverride,
}: TPayPlanSetup) =>
  `insert into public.pay_plans
    (id, created_at, updated_at, employee_id, frequency, rate_basis, base_rate, quota, incentive_per_container, deduction_cap_pct, pto_days_override,
      effective_from, effective_to, rest_weekday, max_loan_amount_override)
    values ('00000000-0000-4000-b530-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${employeeId}', '${frequency}', '${rateBasis}',
      ${baseRate}, ${quota ?? "null"}, ${incentivePerContainer ?? "null"}, ${deductionCapPct ?? "null"}, ${ptoDaysOverride ?? "null"},
      '${effectiveFrom}', ${effectiveTo == null ? "null" : `'${effectiveTo}'`}, ${restWeekday ?? "null"}, ${maxLoanAmountOverride ?? "null"})`;
