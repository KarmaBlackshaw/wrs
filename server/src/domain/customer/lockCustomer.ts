import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { customerNotFound } from "../../lib/errors/customerNotFound.ts";
import type { DomainError } from "../../lib/errors/domainError.ts";

export const lockCustomer = async (trx: Transaction<TDatabase>, customerId: string | null, toMissing: () => DomainError = customerNotFound) => {
  const customer = await trx
    .selectFrom("customers")
    .select(["id", "rider_id as riderId", "deposit_waived as depositWaived"])
    .where("id", "=", customerId)
    .forUpdate()
    .executeTakeFirst();

  if (!customer) {
    throw toMissing();
  }

  return customer;
};
