import type { TReceiptName } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { receiptTagNotFound } from "../../lib/errors/receiptTagNotFound.ts";
import { selectReceiptTags } from "./selectReceiptTags.ts";

export const updateReceiptTag = async ({ trx }: TCtx, { id, body: { name } }: { id: string | null; body: TReceiptName }) => {
  const updated = await trx.updateTable("receipt_tags").set({ name }).where("id", "=", id).returning("id").executeTakeFirst();

  if (!updated) {
    throw receiptTagNotFound();
  }

  const tag = await selectReceiptTags(trx).where("t.id", "=", updated.id).executeTakeFirstOrThrow();

  return tag;
};
