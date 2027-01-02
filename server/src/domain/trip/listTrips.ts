import type { TTripListQuery } from "@wrs/contract/trip";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { canSeeAllTrips } from "./canSeeAllTrips.ts";
import { selectTrips } from "./selectTrips.ts";
import { toTrip } from "./toTrip.ts";

export const listTrips = async (ctx: TCtx, { query: { page, pageSize, from, to, status, riderId } }: { query: TTripListQuery }) => {
  const riderFilter = canSeeAllTrips(ctx) ? riderId : ctx.actor.id;

  const rows = selectTrips(ctx.trx)
    .where((eb) =>
      eb.and([
        ...(riderFilter ? [eb("t.rider_id", "=", riderFilter)] : []),
        ...(status ? [eb("t.status", "=", status)] : []),
        ...(from ? [eb("t.loaded_at", ">=", manilaDayStart(from))] : []),
        ...(to ? [eb("t.loaded_at", "<", sql<Date>`${manilaDayStart(to)} + interval '1 day'`)] : []),
      ])
    )
    .orderBy("t.loaded_at", "desc")
    .orderBy("t.id", "desc");

  const { items, ...paging } = await readPage(ctx.trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toTrip) };
};
