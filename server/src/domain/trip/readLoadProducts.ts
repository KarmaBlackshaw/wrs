import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const readLoadProducts = (trx: Transaction<TDatabase>, productIds: readonly string[]) =>
  trx
    .selectFrom("products as p")
    .leftJoin("container_types as ct", "ct.code", "p.container_type")
    .select((eb) => [
      "p.id",
      "p.name",
      "p.active as isActive",
      "p.container_type as containerType",
      eb.fn.coalesce("ct.deliverable", eb.lit(false)).as("isDeliverable"),
    ])
    .where("p.id", "in", productIds)
    .execute();
