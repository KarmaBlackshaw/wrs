import type { TAttachment, TAttachmentCreateBody } from "@wrs/contract/attachment";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { notFound } from "../../lib/errors/notFound.ts";
import { roleForbidden } from "../../lib/errors/roleForbidden.ts";
import { readRecordAccess } from "./readRecordAccess.ts";
import { selectAttachments } from "./selectAttachments.ts";
import { toAttachment } from "./toAttachment.ts";

export const createAttachment = async (ctx: TCtx, { body: { recordType, recordId, fileId } }: { body: TAttachmentCreateBody }): Promise<TAttachment> => {
  const { trx, actor, now } = ctx;
  const { access } = await readRecordAccess(ctx, { recordType, recordId });

  if (access === "none") {
    throw notFound();
  }

  if (access !== "edit") {
    throw roleForbidden();
  }

  const file = await trx.selectFrom("files").select("id").where("id", "=", fileId).where("uploaded_by", "=", actor.id).executeTakeFirst();

  if (!file) {
    throw new DomainError({
      statusCode: 422,
      code: "reference.not_found",
      message: "Referenced record not found.",
      details: { field: "fileId" },
    });
  }

  const { id } = await trx
    .insertInto("attachments")
    .values({ record_type: recordType, record_id: recordId, file_id: fileId, created_by: actor.id, created_at: now })
    .returning("id")
    .executeTakeFirstOrThrow();

  const row = await selectAttachments(trx).where("a.id", "=", id).executeTakeFirstOrThrow();

  return toAttachment(row, true);
};
