import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertReceiptCategoryOptions = { db: Kysely<TDatabase>; id: string; name: string; parentId?: string };

export const insertReceiptCategory = async ({ db, id, name, parentId }: TInsertReceiptCategoryOptions) => {
  await db
    .insertInto("receipt_categories")
    .values({ id, name, parent_id: parentId ?? null, created_at: CREATED_AT })
    .execute();
};
