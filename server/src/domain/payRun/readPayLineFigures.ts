import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { settingNotSet } from "../../lib/errors/settingNotSet.ts";
import { readPermissions } from "../access/readPermissions.ts";
import { planIdOn } from "../payPlan/planIdOn.ts";
import { workingDays } from "../payPlan/workingDays.ts";
import { settingAt } from "../setting/settingAt.ts";
import type { TPayLineFigures } from "./computePayLine.ts";
import { debtsDue } from "./debtsDue.ts";
import { leaveYears } from "./leaveYears.ts";
import type { TLockedPayRun } from "./lockDraftPayRun.ts";
import { riderCredit } from "./riderCredit.ts";
import { riderTripDays } from "./riderTripDays.ts";
import { toLeaveDays } from "./toLeaveDays.ts";

type TPayLineTarget = { run: TLockedPayRun; employeeId: string };

export const readPayLineFigures = async ({ trx, now }: Pick<TCtx, "trx" | "now">, { run, employeeId: id }: TPayLineTarget): Promise<TPayLineFigures> => {
  const { id: runId, periodStart, periodEnd } = run;
  const { permissions } = await readPermissions(trx, id);
  const isRider = permissions.includes("trips.drive");

  const employeeId = sql.val(id);
  const firstDay = sql<string>`${periodStart}::date`;
  const lastDay = sql<string>`${periodEnd}::date`;
  const endsAt = sql<Date>`(${manilaDayStart(sql<string>`(${lastDay} + 1)`)} - interval '1 millisecond')`;

  const figures = await trx
    .selectFrom("pay_plans as p")
    .innerJoin("employees as e", "e.id", "p.employee_id")
    .select(({ ref, selectFrom }) => [
      "e.hire_date as hireDate",
      "p.rate_basis as rateBasis",
      "p.base_rate as baseRate",
      sql<string | null>`${ref("p.deduction_cap_pct")}::text`.as("planCapPct"),
      sql<string | null>`(${settingAt("pay.deductionCapPct", endsAt)} #>> '{}')::numeric::text`.as("settingCapPct"),
      sql<number | null>`coalesce(${ref("p.quota")}, (${settingAt("rider.dailyQuota", endsAt)} #>> '{}')::integer)`.as("quota"),
      sql<number | null>`coalesce(${ref("p.incentive_per_container")}, (${settingAt("rider.incentivePerContainer", endsAt)} #>> '{}')::integer)`.as(
        "incentivePerContainer"
      ),
      workingDays({ employeeId, from: firstDay, to: lastDay }).as("workingDays"),
      leaveYears({ employeeId, periodStart, periodEnd, now }).as("leaveYears"),
      selectFrom("pay_lines as l")
        .select("l.days_worked_override as daysOverride")
        .where("l.run_id", "=", runId)
        .where("l.employee_id", "=", id)
        .as("daysOverride"),
      sql<number>`coalesce(${selectFrom("pay_line_adjustments as a")
        .select(({ fn }) => fn.sum<number>("a.amount").as("total"))
        .where("a.run_id", "=", runId)
        .where("a.employee_id", "=", id)}, 0)`.as("adjustmentsTotal"),
      debtsDue({ employeeId, runId, periodStart, periodEnd }).as("debts"),
    ])
    .$if(isRider, (query) =>
      query.select([
        riderTripDays({ employeeId, periodStart, periodEnd }).as("deliveredByDay"),
        riderCredit({ employeeId, runId, periodStart, endsAt }).as("credit"),
      ])
    )
    .where("p.id", "=", planIdOn({ employeeId, date: lastDay }))
    .executeTakeFirst();

  if (!figures) {
    throw referenceNotFound({ message: "The employee has no pay plan for this period.", field: "employeeId" });
  }

  const { hireDate, planCapPct, settingCapPct, quota, incentivePerContainer, leaveYears: storedYears, deliveredByDay, credit, ...rest } = figures;

  if (settingCapPct == null) {
    throw settingNotSet("pay.deductionCapPct");
  }

  const years = storedYears.map(({ fullDays, ...year }) => {
    if (fullDays == null) {
      throw settingNotSet("pto.daysPerYear");
    }

    return { ...year, fullDays };
  });

  if (quota == null) {
    throw settingNotSet("rider.dailyQuota");
  }

  if (incentivePerContainer == null) {
    throw settingNotSet("rider.incentivePerContainer");
  }

  return {
    ...rest,
    capPct: planCapPct ?? settingCapPct,
    quota,
    incentivePerContainer,
    leave: toLeaveDays({ hireDate, years }),
    rider: deliveredByDay && credit ? { deliveredByDay, credit } : undefined,
  };
};
