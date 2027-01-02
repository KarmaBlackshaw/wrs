import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const voidSnapshot = async (db: Kysely<TDatabase>) => {
  const movements = await db.selectFrom("container_movements").selectAll().orderBy("id").execute();
  const stockEntries = await db.selectFrom("stock_entries").selectAll().orderBy("id").execute();
  const deposits = await db.selectFrom("deposit_entries").selectAll().orderBy("id").execute();
  const refunds = await db.selectFrom("void_refunds").selectAll().orderBy("id").execute();
  const deliveries = await db.selectFrom("deliveries").select(["id", "voided_at"]).orderBy("id").execute();
  const sales = await db.selectFrom("walk_in_sales").select(["id", "voided_at"]).orderBy("id").execute();
  const payments = await db.selectFrom("payments").select(["id", "voided_at"]).orderBy("id").execute();

  return { movements, stockEntries, deposits, refunds, deliveries, sales, payments };
};
