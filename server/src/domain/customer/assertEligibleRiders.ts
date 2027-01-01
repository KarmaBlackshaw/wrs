import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { riderNotEligible } from "../../lib/errors/riderNotEligible.ts";
import { readPermissionHolders } from "../access/readPermissionHolders.ts";

export const assertEligibleRiders = async (trx: Transaction<TDatabase>, { riderIds, field }: { riderIds: readonly string[]; field: string }) => {
  const holders = await readPermissionHolders(trx, "trips.drive");
  const refusedRiderId = riderIds.map((riderId) => riderId.toLowerCase()).find((riderId) => !holders.includes(riderId));

  if (refusedRiderId) {
    throw riderNotEligible({ field, riderId: refusedRiderId });
  }
};
