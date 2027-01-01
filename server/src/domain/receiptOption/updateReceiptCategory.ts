import type { TReceiptName } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { receiptCategoryNotFound } from "../../lib/errors/receiptCategoryNotFound.ts";
import { selectReceiptCategories } from "./selectReceiptCategories.ts";

export const updateReceiptCategory = async ({ trx }: TCtx, { id, body: { name } }: { id: string | null; body: TReceiptName }) => {
  const updated = await trx.updateTable("receipt_categories").set({ name }).where("id", "=", id).returning("id").executeTakeFirst();

  if (!updated) {
    throw receiptCategoryNotFound();
  }

  const category = await selectReceiptCategories(trx).where("c.id", "=", updated.id).executeTakeFirstOrThrow();

  return category;
};
