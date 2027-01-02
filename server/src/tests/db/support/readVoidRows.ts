import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readVoidRows = async ({ db, voidId }: { db: Kysely<TDatabase>; voidId: string }) => {
  const movements = await db
    .selectFrom("container_movements")
    .select(["type", "container_type", "qty", "full", "from_location", "to_location", "rider_id", "customer_id", "reason", "created_by", "created_at"])
    .where("ref_type", "=", "void")
    .where("ref_id", "=", voidId)
    .orderBy("type")
    .orderBy("qty")
    .execute();

  const stockEntries = await db
    .selectFrom("stock_entries")
    .select(["consumable_id", "kind", "qty", "reason", "created_by", "created_at"])
    .where("ref_type", "=", "void")
    .where("ref_id", "=", voidId)
    .orderBy("qty")
    .execute();

  const deposits = await db
    .selectFrom("deposit_entries")
    .select(["customer_id", "container_type", "qty", "amount", "kind", "method", "trip_id", "drawer_session_id", "created_by", "created_at"])
    .where("ref_type", "=", "void")
    .where("ref_id", "=", voidId)
    .orderBy("amount")
    .execute();

  const refunds = await db
    .selectFrom("void_refunds")
    .select(["amount", "method", "drawer_session_id", "created_by", "created_at"])
    .where("void_id", "=", voidId)
    .orderBy("amount")
    .execute();

  return { movements, stockEntries, deposits, refunds };
};
