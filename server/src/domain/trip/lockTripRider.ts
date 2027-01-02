import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { readPermissions } from "../access/readPermissions.ts";

export const lockTripRider = async (trx: Transaction<TDatabase>, riderId: string) => {
  const toMissing = () => referenceNotFound({ message: "Rider not found.", field: "riderId" });
  const { permissions } = await readPermissions(trx, riderId);

  if (!permissions.includes("trips.drive")) {
    throw toMissing();
  }

  const rider = await trx.selectFrom("employees").select("id").where("id", "=", riderId).where("active", "=", true).forUpdate().executeTakeFirst();

  if (!rider) {
    throw toMissing();
  }

  return rider.id;
};
