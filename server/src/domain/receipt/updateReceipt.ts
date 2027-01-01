import { receiptDetailsSchema } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { receiptNotFound } from "../../lib/errors/receiptNotFound.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { insertReceiptTags } from "./insertReceiptTags.ts";
import { readReceipt } from "./readReceipt.ts";
import { readReceiptInput } from "./readReceiptInput.ts";

export const updateReceipt = async (ctx: TCtx, { id, readBody }: { id: string | null; readBody: TReadBody }) => {
  const { trx } = ctx;

  const existing = await trx.selectFrom("receipts").select(["id", "total", "tax"]).where("id", "=", id).forUpdate().executeTakeFirst();

  if (!existing) {
    throw receiptNotFound();
  }

  const { businessId, categoryId, details, tagIds } = await readReceiptInput(ctx, { readBody, detailsSchema: receiptDetailsSchema.partial() });
  const total = details.total ?? existing.total;
  const tax = details.tax === undefined ? existing.tax : (details.tax ?? 0);

  if (tax > total) {
    throw invalidField("tax");
  }

  await trx
    .updateTable("receipts")
    .set({
      business_id: businessId,
      category_id: categoryId,
      merchant: details.merchant,
      receipt_date: details.date,
      total,
      tax,
      note: details.note === undefined ? undefined : details.note || null,
    })
    .where("id", "=", existing.id)
    .execute();

  if (tagIds !== undefined) {
    await trx.deleteFrom("receipt_tag_links").where("receipt_id", "=", existing.id).execute();
    await insertReceiptTags(trx, { receiptId: existing.id, tagIds: tagIds ?? [] });
  }

  return readReceipt(trx, existing.id);
};
