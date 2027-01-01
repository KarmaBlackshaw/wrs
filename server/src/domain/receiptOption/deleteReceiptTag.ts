import type { TCtx } from "../../lib/context/makeCtx.ts";
import { receiptTagNotFound } from "../../lib/errors/receiptTagNotFound.ts";

export const deleteReceiptTag = async ({ trx }: TCtx, { id }: { id: string | null }) => {
  const deleted = await trx.deleteFrom("receipt_tags").where("id", "=", id).returning("id").executeTakeFirst();

  if (!deleted) {
    throw receiptTagNotFound();
  }

  return null;
};
