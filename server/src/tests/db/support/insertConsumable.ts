import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertConsumableOptions = { db: Kysely<TDatabase>; id: string; name: string; reorderLevel?: number };

export const insertConsumable = async ({ db, id, name, reorderLevel }: TInsertConsumableOptions) => {
  await db
    .insertInto("consumables")
    .values({ id, name, unit: "pc", kind: "general", reorder_level: reorderLevel, created_at: CREATED_AT, updated_at: CREATED_AT })
    .execute();
};
