import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { planIdOn } from "../payPlan/planIdOn.ts";
import { readSettingAt } from "../setting/readSettingAt.ts";

export const readLoanMaximum = async ({ trx, actor, now }: Pick<TCtx, "trx" | "actor" | "now">) => {
  const plan = await trx
    .selectFrom("pay_plans")
    .select("max_loan_amount_override as override")
    .where("id", "=", planIdOn({ employeeId: sql.val(actor.id), date: manilaDate(now) }))
    .executeTakeFirst();

  if (plan?.override != null) {
    return plan.override;
  }

  const maximum = await readSettingAt(trx, { key: "loan.maxAmount", at: now });

  return maximum;
};
