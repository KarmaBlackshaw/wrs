import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { readPermissionHolders } from "./readPermissionHolders.ts";

export const assertAdminRemains = async (trx: Transaction<TDatabase>) => {
  const holders = await readPermissionHolders(trx, "staff.roles");

  if (holders.length === 0) {
    throw new DomainError({ statusCode: 409, code: "employee.last_owner", message: "At least one active employee must be able to manage roles." });
  }
};
