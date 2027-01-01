import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { customerNotFound } from "../../lib/errors/customerNotFound.ts";

export const lockCustomer = async (trx: Transaction<TDatabase>, customerId: string | null) => {
  const customer = await trx.selectFrom("customers").select("id").where("id", "=", customerId).forUpdate().executeTakeFirst();

  if (!customer) {
    throw customerNotFound(customerId);
  }

  return customer;
};
