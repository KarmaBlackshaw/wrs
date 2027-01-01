import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertPayPlanOptions = {
  db: Kysely<TDatabase>;
  employeeId: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  restWeekday?: number;
  maxLoanAmountOverride?: number;
};

export const insertPayPlan = async ({
  db,
  employeeId,
  effectiveFrom = "2026-01-01",
  effectiveTo,
  restWeekday,
  maxLoanAmountOverride,
}: TInsertPayPlanOptions) => {
  await db
    .insertInto("pay_plans")
    .values({
      id: randomUUID(),
      employee_id: employeeId,
      frequency: "weekly",
      rate_basis: "per_day",
      base_rate: 50_000,
      effective_from: effectiveFrom,
      effective_to: effectiveTo,
      rest_weekday: restWeekday,
      max_loan_amount_override: maxLoanAmountOverride,
      created_at: "2026-01-01T00:00:00Z",
    })
    .execute();
};
