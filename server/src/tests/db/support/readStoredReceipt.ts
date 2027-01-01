import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readStoredReceipt = async ({ db, id }: { db: Kysely<TDatabase>; id: string }) => {
  const receipt = await db
    .selectFrom("receipts")
    .select([
      "file_id as fileId",
      "business_id as businessId",
      "category_id as categoryId",
      "merchant",
      "receipt_date as date",
      "total",
      "tax",
      "note",
      "created_by as createdBy",
      "created_at as createdAt",
      "updated_at as updatedAt",
    ])
    .where("id", "=", id)
    .executeTakeFirst();

  if (!receipt) {
    return undefined;
  }

  const links = await db.selectFrom("receipt_tag_links").select("tag_id").where("receipt_id", "=", id).orderBy("tag_id").execute();

  return { ...receipt, tagIds: links.map((link) => link.tag_id) };
};
