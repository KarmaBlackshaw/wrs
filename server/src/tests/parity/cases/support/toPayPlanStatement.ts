import { SETUP_TIME } from "./setupTime.ts";

type TPayPlanSetup = {
  n: number;
  employeeId: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  restWeekday?: number;
  maxLoanAmountOverride?: number;
};

export const toPayPlanStatement = ({ n, employeeId, effectiveFrom = "2026-01-01", effectiveTo, restWeekday, maxLoanAmountOverride }: TPayPlanSetup) =>
  `insert into public.pay_plans
    (id, created_at, updated_at, employee_id, frequency, rate_basis, base_rate, effective_from, effective_to, rest_weekday, max_loan_amount_override)
    values ('00000000-0000-4000-b530-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${employeeId}', 'weekly', 'per_day', 40000,
      '${effectiveFrom}', ${effectiveTo == null ? "null" : `'${effectiveTo}'`}, ${restWeekday ?? "null"}, ${maxLoanAmountOverride ?? "null"})`;
