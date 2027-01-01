import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertReceiptOptions = {
  db: Kysely<TDatabase>;
  id: string;
  fileId: string;
  createdBy: string;
  businessId?: string;
  categoryId?: string;
  merchant?: string;
  date?: string;
  total?: number;
  tax?: number;
  note?: string;
  tagIds?: readonly string[];
};

export const insertReceipt = async ({
  db,
  id,
  fileId,
  createdBy,
  businessId,
  categoryId,
  merchant = "Shop",
  date = "2026-01-02",
  total = 100,
  tax = 0,
  note,
  tagIds = [],
}: TInsertReceiptOptions) => {
  await db
    .insertInto("receipts")
    .values({
      id,
      file_id: fileId,
      created_by: createdBy,
      business_id: businessId ?? null,
      category_id: categoryId ?? null,
      merchant,
      receipt_date: date,
      total,
      tax,
      note: note ?? null,
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
    })
    .execute();

  for (const tagId of tagIds) {
    await db.insertInto("receipt_tag_links").values({ receipt_id: id, tag_id: tagId }).execute();
  }
};
