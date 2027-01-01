import { receiptUpdateSchema, type TReceiptDetails } from "@wrs/contract/receipt";
import type { z } from "zod";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { readTagIds } from "./readTagIds.ts";

type TReceiptInputOptions<D> = { readBody: TReadBody; detailsSchema: z.ZodType<D> };

export const readReceiptInput = async <D extends Partial<TReceiptDetails>>({ trx, now }: TCtx, { readBody, detailsSchema }: TReceiptInputOptions<D>) => {
  const { businessId } = readBody(receiptUpdateSchema.pick({ businessId: true }));

  if (businessId != null) {
    const business = await trx.selectFrom("receipt_businesses").select("id").where("id", "=", businessId).executeTakeFirst();

    if (!business) {
      throw referenceNotFound({ message: "The selected business was not found.", field: "businessId" });
    }
  }

  const { categoryId } = readBody(receiptUpdateSchema.pick({ categoryId: true }));

  if (categoryId != null) {
    const category = await trx.selectFrom("receipt_categories").select("id").where("id", "=", categoryId).executeTakeFirst();

    if (!category) {
      throw referenceNotFound({ message: "The selected category was not found.", field: "categoryId" });
    }
  }

  const details = readBody(detailsSchema);

  if (details.date !== undefined) {
    const { today } = await trx.selectNoFrom(manilaDate(now).as("today")).executeTakeFirstOrThrow();

    if (details.date > today) {
      throw invalidField("date");
    }
  }

  let tagIds: TReceiptDetails["tagIds"] = details.tagIds;

  if (tagIds) {
    tagIds = await readTagIds(trx, tagIds);
  }

  return { businessId, categoryId, details, tagIds };
};
