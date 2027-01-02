import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertStockEntryOptions = { db: Kysely<TDatabase>; consumableId: string; qty: number; createdAt: string; createdBy: string };

export const insertStockEntry = async ({ db, consumableId, qty, createdAt, createdBy }: TInsertStockEntryOptions) => {
  await db
    .insertInto("stock_entries")
    .values({ id: randomUUID(), consumable_id: consumableId, kind: "stock_take", qty, created_by: createdBy, created_at: createdAt })
    .execute();
};
