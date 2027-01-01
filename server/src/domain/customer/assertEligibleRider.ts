import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { readPermissionHolders } from "../access/readPermissionHolders.ts";

export const assertEligibleRider = async (trx: Transaction<TDatabase>, riderId: string) => {
  const holders = await readPermissionHolders(trx, "trips.drive");
  const storedId = riderId.toLowerCase();

  if (!holders.includes(storedId)) {
    throw new DomainError({
      statusCode: 422,
      code: "reference.not_found",
      message: "The selected rider can't take customers.",
      details: { field: "riderId", riderId: storedId },
    });
  }
};
