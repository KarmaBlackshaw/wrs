import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const insertReceiptTags = async (trx: Transaction<TDatabase>, { receiptId, tagIds }: { receiptId: string; tagIds: readonly string[] }) => {
  if (tagIds.length === 0) {
    return;
  }

  await trx
    .insertInto("receipt_tag_links")
    .values(tagIds.map((tagId) => ({ receipt_id: receiptId, tag_id: tagId })))
    .execute();
};
