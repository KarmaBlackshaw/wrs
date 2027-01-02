import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TVoidRef } from "./lockVoidRecord.ts";

export const readReversalRows = async (trx: Transaction<TDatabase>, { refType, refId }: TVoidRef) => {
  const movements = await trx
    .selectFrom("container_movements")
    .select([
      "type",
      "container_type as containerType",
      "qty",
      "full as isFull",
      "from_location as from",
      "to_location as to",
      "rider_id as riderId",
      "customer_id as customerId",
    ])
    .where("ref_type", "=", refType)
    .where("ref_id", "=", refId)
    .where("type", "<>", "filled")
    .orderBy("created_at")
    .orderBy("id")
    .execute();

  const stockEntries = await trx
    .selectFrom("stock_entries")
    .select(["consumable_id as consumableId", "qty"])
    .where("ref_type", "=", refType)
    .where("ref_id", "=", refId)
    .orderBy("created_at")
    .orderBy("id")
    .execute();

  const deposits = await trx
    .selectFrom("deposit_entries")
    .select([
      "customer_id as customerId",
      "container_type as containerType",
      "qty",
      "amount",
      "method",
      "trip_id as tripId",
      "drawer_session_id as drawerSessionId",
    ])
    .where("ref_type", "=", refType)
    .where("ref_id", "=", refId)
    .where("kind", "=", "collected")
    .orderBy("created_at")
    .orderBy("id")
    .execute();

  return { movements, stockEntries, deposits };
};
