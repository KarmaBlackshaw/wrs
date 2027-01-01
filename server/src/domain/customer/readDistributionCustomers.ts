import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { customerReferenceNotFound } from "../../lib/errors/customerReferenceNotFound.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";

export const readDistributionCustomers = async (trx: Transaction<TDatabase>, { customerIds, field }: { customerIds: readonly string[]; field: string }) => {
  const rows = await trx
    .selectFrom("customers as c")
    .leftJoin("employees as r", "r.id", "c.rider_id")
    .select((eb) => [
      "c.id",
      "c.rider_id as riderId",
      "c.first_name as firstName",
      "c.last_name as lastName",
      sql<string | null>`${eb.ref("r.first_name")} || ' ' || ${eb.ref("r.last_name")}`.as("riderName"),
    ])
    .where("c.id", "in", customerIds)
    .execute();

  const customerById = new Map(rows.map(({ firstName, lastName, ...row }) => [row.id, { ...row, name: toFullName({ firstName, lastName }) }]));

  return customerIds.map((customerId) => {
    const customer = customerById.get(customerId);

    if (!customer) {
      throw customerReferenceNotFound({ message: "The selected customer does not exist.", field, customerId });
    }

    return customer;
  });
};
