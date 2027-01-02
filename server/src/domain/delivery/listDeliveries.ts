import type { TDeliveryListQuery } from "@wrs/contract/trip";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { tripNotOwner } from "../../lib/errors/tripNotOwner.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { canSeeAllTrips } from "../trip/canSeeAllTrips.ts";
import { selectDeliveries } from "./selectDeliveries.ts";
import { toDelivery } from "./toDelivery.ts";

export const listDeliveries = async (ctx: TCtx, { query: { page, pageSize, customerId, tripId } }: { query: TDeliveryListQuery }) => {
  const { trx, actor } = ctx;
  const isRiderOnly = !canSeeAllTrips(ctx);

  if (isRiderOnly && tripId) {
    const trip = await trx.selectFrom("trips").select("rider_id as riderId").where("id", "=", tripId).executeTakeFirst();

    if (trip && trip.riderId !== actor.id) {
      throw tripNotOwner();
    }
  }

  const rows = selectDeliveries(trx)
    .where((eb) =>
      eb.and([
        ...(isRiderOnly ? [eb("t.rider_id", "=", actor.id)] : []),
        ...(customerId ? [eb("d.customer_id", "=", customerId)] : []),
        ...(tripId ? [eb("d.trip_id", "=", tripId)] : []),
      ])
    )
    .orderBy("d.created_at", "desc")
    .orderBy("d.id", "desc");

  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toDelivery) };
};
