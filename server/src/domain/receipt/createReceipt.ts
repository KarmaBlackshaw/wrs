import { receiptCreateSchema, receiptDetailsSchema } from "@wrs/contract/receipt";
import { z } from "zod";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { assertReceiptPhoto } from "./assertReceiptPhoto.ts";
import { insertReceiptTags } from "./insertReceiptTags.ts";
import { readReceipt } from "./readReceipt.ts";
import { readReceiptInput } from "./readReceiptInput.ts";

const photoSchema = z.object({ fileId: receiptCreateSchema.shape.fileId });

export const createReceipt = async (ctx: TCtx, { readBody }: { readBody: TReadBody }) => {
  const { trx, actor, now } = ctx;
  const { fileId } = readBody(photoSchema);

  await assertReceiptPhoto(trx, fileId);

  const { businessId, categoryId, details, tagIds } = await readReceiptInput(ctx, { readBody, detailsSchema: receiptDetailsSchema });
  const tax = details.tax ?? 0;

  if (tax > details.total) {
    throw invalidField("tax");
  }

  const created = await trx
    .insertInto("receipts")
    .values({
      file_id: fileId,
      business_id: businessId ?? null,
      category_id: categoryId ?? null,
      merchant: details.merchant,
      receipt_date: details.date,
      total: details.total,
      tax,
      note: details.note || null,
      created_by: actor.id,
      created_at: now,
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  await insertReceiptTags(trx, { receiptId: created.id, tagIds: tagIds ?? [] });

  return readReceipt(trx, created.id);
};
