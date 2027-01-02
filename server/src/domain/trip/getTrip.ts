import type { TCtx } from "../../lib/context/makeCtx.ts";
import { tripNotOwner } from "../../lib/errors/tripNotOwner.ts";
import { canSeeAllTrips } from "./canSeeAllTrips.ts";
import { readTrip } from "./readTrip.ts";

export const getTrip = async (ctx: TCtx, { id }: { id: string | null }) => {
  const trip = await readTrip(ctx, id);

  if (!canSeeAllTrips(ctx) && trip.riderId !== ctx.actor.id) {
    throw tripNotOwner();
  }

  return trip;
};
