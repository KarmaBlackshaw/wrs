import type { TCtx } from "../../lib/context/makeCtx.ts";
import { receiptCategoryNotFound } from "../../lib/errors/receiptCategoryNotFound.ts";

export const deleteReceiptCategory = async ({ trx }: TCtx, { id }: { id: string | null }) => {
  const deleted = await trx.deleteFrom("receipt_categories").where("id", "=", id).returning("id").executeTakeFirst();

  if (!deleted) {
    throw receiptCategoryNotFound();
  }

  return null;
};
