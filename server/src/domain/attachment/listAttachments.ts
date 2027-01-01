import type { TAttachmentList, TAttachmentTarget } from "@wrs/contract/attachment";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { notFound } from "../../lib/errors/notFound.ts";
import { readRecordAccess } from "./readRecordAccess.ts";
import { selectAttachments } from "./selectAttachments.ts";
import { toAttachment } from "./toAttachment.ts";

export const listAttachments = async (ctx: TCtx, { query: { recordType, recordId } }: { query: TAttachmentTarget }): Promise<TAttachmentList> => {
  const { access, canManage } = await readRecordAccess(ctx, { recordType, recordId });

  if (access === "none") {
    throw notFound();
  }

  const isEdit = access === "edit";
  const canRemoveAny = isEdit && canManage;

  const rows = await selectAttachments(ctx.trx)
    .where("a.record_type", "=", recordType)
    .where("a.record_id", "=", recordId)
    .where("a.deleted_at", "is", null)
    .orderBy("a.created_at")
    .orderBy("a.id")
    .execute();

  return {
    items: rows.map((row) => toAttachment(row, canRemoveAny || (isEdit && row.createdBy === ctx.actor.id))),
    canAdd: isEdit,
  };
};
