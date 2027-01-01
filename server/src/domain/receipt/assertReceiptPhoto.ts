import { RECEIPT_PHOTO_MIMES } from "@wrs/contract/rules/receiptPhotoMimes";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { receiptPhotoTypeNotAllowed } from "../../lib/errors/receiptPhotoTypeNotAllowed.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

export const assertReceiptPhoto = async (trx: Transaction<TDatabase>, fileId: string) => {
  const file = await trx.selectFrom("files").select("mime").where("id", "=", fileId).executeTakeFirst();

  if (!file) {
    throw referenceNotFound({ message: "The receipt photo was not found.", field: "fileId" });
  }

  if (!RECEIPT_PHOTO_MIMES.some((mime) => mime === file.mime)) {
    throw receiptPhotoTypeNotAllowed();
  }
};
