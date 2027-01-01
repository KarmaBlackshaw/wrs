import { RECEIPT_PHOTO_MIMES } from "@wrs/contract/rules/receiptPhotoMimes";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { receiptPhotoTypeNotAllowed } from "../../lib/errors/receiptPhotoTypeNotAllowed.ts";

export const authorizeReceiptScan = async ({ trx }: TCtx, { body: { fileId } }: { body: { fileId: string } }) => {
  const file = await trx.selectFrom("files").select(["id", "mime"]).where("id", "=", fileId).executeTakeFirst();

  if (!file) {
    throw new DomainError({ statusCode: 404, code: "not_found", message: "File not found." });
  }

  const mime = RECEIPT_PHOTO_MIMES.find((candidate) => candidate === file.mime);

  if (!mime) {
    throw receiptPhotoTypeNotAllowed();
  }

  return { fileId: file.id, mime };
};
