import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

const PHOTO_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const assertReceiptPhoto = async (trx: Transaction<TDatabase>, fileId: string) => {
  const file = await trx.selectFrom("files").select("mime").where("id", "=", fileId).executeTakeFirst();

  if (!file) {
    throw referenceNotFound({ message: "The receipt photo was not found.", field: "fileId" });
  }

  if (!PHOTO_MIMES.has(file.mime)) {
    throw new DomainError({
      statusCode: 422,
      code: "file.type_not_allowed",
      message: "Receipt photos must be JPEG, PNG or WebP images.",
      details: { field: "fileId" },
    });
  }
};
