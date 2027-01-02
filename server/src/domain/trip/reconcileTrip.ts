import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { lockTrip } from "./lockTrip.ts";
import { readTrip } from "./readTrip.ts";

export const reconcileTrip = async (ctx: TCtx, { id }: { id: string | null }) => {
  const { trx, actor, now } = ctx;
  const trip = await lockTrip(trx, id);

  if (trip.status !== "returned") {
    throw new DomainError({
      statusCode: 409,
      code: "trip.not_returned",
      message: "Only a received trip can be reconciled.",
      details: { status: trip.status },
    });
  }

  await trx.updateTable("trips").set({ status: "reconciled", reconciled_by: actor.id, reconciled_at: now }).where("id", "=", trip.id).execute();

  return readTrip(ctx, trip.id);
};
