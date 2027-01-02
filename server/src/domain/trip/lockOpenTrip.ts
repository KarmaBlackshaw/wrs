import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { tripNotOwner } from "../../lib/errors/tripNotOwner.ts";
import { lockTrip } from "./lockTrip.ts";

export const lockOpenTrip = async ({ trx, actor }: Pick<TCtx, "trx" | "actor">, tripId: string) => {
  const trip = await lockTrip(trx, tripId, () => referenceNotFound({ message: "Trip not found.", field: "tripId" }));

  if (trip.riderId !== actor.id) {
    throw tripNotOwner();
  }

  if (trip.status !== "open") {
    throw new DomainError({
      statusCode: 409,
      code: "trip.not_open",
      message: "This trip is no longer open.",
      details: { tripId: trip.id, status: trip.status },
    });
  }

  return trip;
};
