import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { DomainError } from "../../lib/errors/domainError.ts";
import { tripNotFound } from "../../lib/errors/tripNotFound.ts";

export const lockTrip = async (trx: Transaction<TDatabase>, tripId: string | null, toMissing: () => DomainError = tripNotFound) => {
  const trip = await trx
    .selectFrom("trips")
    .select(["id", "rider_id as riderId", "status", "received_drawer_session_id as receivedDrawerSessionId"])
    .where("id", "=", tripId)
    .forUpdate()
    .executeTakeFirst();

  if (!trip) {
    throw toMissing();
  }

  return trip;
};
