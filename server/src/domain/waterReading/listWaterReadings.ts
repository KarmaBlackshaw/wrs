import type { TWaterReadingListQuery } from "@wrs/contract/water";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectWaterReadings } from "./selectWaterReadings.ts";
import { toWaterReading } from "./toWaterReading.ts";

export const listWaterReadings = async ({ trx }: TCtx, { query: { page, pageSize, from, to } }: { query: TWaterReadingListQuery }) => {
  const rows = selectWaterReadings(trx)
    .where((eb) =>
      eb.and([
        ...(from ? [eb("w.at", ">=", manilaDayStart(from))] : []),
        ...(to ? [eb("w.at", "<", sql<Date>`${manilaDayStart(to)} + interval '24 hours'`)] : []),
      ])
    )
    .orderBy("w.at", "desc")
    .orderBy("w.id", "desc");

  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toWaterReading) };
};
