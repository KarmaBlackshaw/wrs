import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const assertCustomerNameIsFree = async (trx: Transaction<TDatabase>, { firstName, lastName }: { firstName: string; lastName: string }) => {
  const matches = await trx
    .selectFrom("customers")
    .select(["id", "first_name as firstName", "last_name as lastName", "phone", "address"])
    .where(({ ref }) => sql<boolean>`lower(${ref("first_name")}) = lower(${firstName}::text) and lower(${ref("last_name")}) = lower(${lastName}::text)`)
    .orderBy("created_at")
    .orderBy("id")
    .execute();

  if (matches.length) {
    throw new DomainError({
      statusCode: 409,
      code: "customer.duplicate_name",
      message: `A customer named ${firstName} ${lastName} already exists.`,
      details: { matches },
    });
  }
};
