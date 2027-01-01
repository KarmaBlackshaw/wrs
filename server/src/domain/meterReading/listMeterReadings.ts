import type { TMeterReadingListQuery } from "@wrs/contract/maintenance";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectMeterReadings } from "./selectMeterReadings.ts";
import { toMeterReading } from "./toMeterReading.ts";

export const listMeterReadings = async ({ trx }: TCtx, { query: { page, pageSize, date } }: { query: TMeterReadingListQuery }) => {
  const readings = selectMeterReadings(trx);

  const matches = date
    ? readings.where("m.at", ">=", manilaDayStart(date)).where("m.at", "<", sql<Date>`${manilaDayStart(date)} + interval '24 hours'`)
    : readings;
  const rows = matches.orderBy("m.at", "desc").orderBy("m.created_at", "desc").orderBy("m.id", "desc");
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toMeterReading) };
};
