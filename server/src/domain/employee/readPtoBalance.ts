import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { settingNotSet } from "../../lib/errors/settingNotSet.ts";
import { workingDays } from "../payPlan/workingDays.ts";
import { ptoFullDays } from "./ptoFullDays.ts";
import { toPtoAllowance } from "./toPtoAllowance.ts";

type TPtoFigures = { year: number; fullDays: number | null; used: number };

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
      ${ptoFullDays({ employeeId, yearEnd: sql.ref("span.year_end"), now })} as "fullDays",
      (select coalesce(sum(${usedDays}), 0)::integer
        from absences as a
        where a.employee_id = ${employeeId} and a."from" <= span.year_end and a."to" >= span.year_start) as used
    from span
  `.execute(trx);
  const [figures] = rows;

  if (!figures) {
    throw new Error("The PTO balance query returned no row.");
  }

  const { year, fullDays, used } = figures;

  if (fullDays == null) {
    throw settingNotSet("pto.daysPerYear");
  }

  const allowance = toPtoAllowance({ fullDays, hireDate, year });

  return { year, allowance, used, remaining: Math.max(0, allowance - used) };
};
