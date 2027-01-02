import { sql } from "kysely";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";

export type TReportRange = ReturnType<typeof toDateRange>;

export const toDateRange = ({ from, to }: { from: string; to: string }) => ({
  from,
  to,
  startsAt: manilaDayStart(from),
  endsAt: sql<Date>`(${manilaDayStart(to)} + interval '24 hours')`,
  lastMoment: new Date(`${to}T23:59:59.999+08:00`),
});
