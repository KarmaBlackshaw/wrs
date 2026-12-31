import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { planIdOn } from "../payPlan/planIdOn.ts";
import { workingDays } from "../payPlan/workingDays.ts";
import { readSettingAt } from "../setting/readSettingAt.ts";
import { toPtoAllowance } from "./toPtoAllowance.ts";

type TPtoFigures = { year: number; settingAt: Date; override: number | null; used: number };

export const readPtoBalance = async ({ trx, now }: Pick<TCtx, "trx" | "now">, { id, hireDate }: { id: string; hireDate: string }) => {
  const employeeId = sql.val(id);

  const usedDays = workingDays({
    employeeId,
    from: sql<string>`greatest(a."from", span.year_start)`,
    to: sql<string>`least(a."to", span.year_end)`,
  });

  const { rows } = await sql<TPtoFigures>`
    with today as (select ${manilaDate(now)} as date),
    span as (
      select date, make_date(extract(year from date)::int, 1, 1) as year_start, make_date(extract(year from date)::int, 12, 31) as year_end
      from today
    )
    select
      extract(year from date)::int as year,
      case when date < year_end then ${now}::timestamptz else ${manilaDayStart(sql.ref("span.year_end"))} end as "settingAt",
      (select pto_days_override from pay_plans where id = ${planIdOn({ employeeId, date: sql.ref("span.date") })}) as override,
      (select coalesce(sum(${usedDays}), 0)::integer
        from absences as a
        where a.employee_id = ${employeeId} and a."from" <= span.year_end and a."to" >= span.year_start) as used
    from span
  `.execute(trx);
  const [figures] = rows;

  if (!figures) {
    throw new Error("The PTO balance query returned no row.");
  }

  const { year, settingAt, override, used } = figures;
  let fullDays = override;

  if (fullDays == null) {
    const daysPerYear = await readSettingAt(trx, { key: "pto.daysPerYear", at: settingAt });
    fullDays = daysPerYear;
  }

  const allowance = toPtoAllowance({ fullDays, hireDate, year });

  return { year, allowance, used, remaining: Math.max(0, allowance - used) };
};
