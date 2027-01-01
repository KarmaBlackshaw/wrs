import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

const MESSAGE = "Referenced record not found.";

export const assertExpenseReferences = async (
  trx: Transaction<TDatabase>,
  { categoryId, receiptFileId }: { categoryId?: string; receiptFileId?: string | null }
) => {
  if (categoryId != null) {
    const category = await trx.selectFrom("expense_categories").select("id").where("id", "=", categoryId).executeTakeFirst();

    if (!category) {
      throw referenceNotFound({ message: MESSAGE, field: "categoryId" });
    }
  }

  if (receiptFileId != null) {
    const file = await trx.selectFrom("files").select("id").where("id", "=", receiptFileId).executeTakeFirst();

    if (!file) {
      throw referenceNotFound({ message: MESSAGE, field: "receiptFileId" });
    }
  }
};
