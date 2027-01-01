import type { TCtx } from "../../lib/context/makeCtx.ts";
import { receiptNotFound } from "../../lib/errors/receiptNotFound.ts";
import { deleteUnusedFile } from "../file/deleteUnusedFile.ts";

export const deleteReceipt = async ({ trx }: TCtx, { id }: { id: string | null }) => {
  const deleted = await trx.deleteFrom("receipts").where("id", "=", id).returning("file_id as fileId").executeTakeFirst();

  if (!deleted) {
    throw receiptNotFound();
  }

  const isRemoved = await deleteUnusedFile(trx, deleted.fileId);

  return { fileId: isRemoved ? deleted.fileId : null };
};
