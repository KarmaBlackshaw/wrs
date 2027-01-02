import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TReportRange } from "./toDateRange.ts";

export const readMonthParts = async (trx: Transaction<TDatabase>, { from, to }: Pick<TReportRange, "from" | "to">) => {
  const { rows } = await sql<{ month: string; from: string; to: string }>`
    select
      to_char(g.d, 'YYYY-MM') as "month",
      greatest(${from}::date, g.d::date) as "from",
      least(${to}::date, (g.d + interval '1 month' - interval '1 day')::date) as "to"
    from generate_series(
      date_trunc('month', ${from}::date::timestamp),
      date_trunc('month', ${to}::date::timestamp),
      interval '1 month'
    ) as g (d)
    where ${from}::date <= ${to}::date
    order by g.d
  `.execute(trx);

  return rows;
};
