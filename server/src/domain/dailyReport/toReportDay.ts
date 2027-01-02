import { sql } from "kysely";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { toManilaIsoDate } from "../../lib/dates/toManilaIsoDate.ts";

export type TReportDay = ReturnType<typeof toReportDay>;

export const toReportDay = ({ date: asked, now }: { date?: string; now: Date }) => {
  const date = asked ?? toManilaIsoDate(now);
  const startsAt = manilaDayStart(date);

  return { date, startsAt, endsAt: sql<Date>`(${startsAt} + interval '24 hours')` };
};
