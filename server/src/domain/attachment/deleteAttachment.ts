import type { TAttachment } from "@wrs/contract/attachment";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { notFound } from "../../lib/errors/notFound.ts";
import { roleForbidden } from "../../lib/errors/roleForbidden.ts";
import { readRecordAccess } from "./readRecordAccess.ts";
import { selectAttachments } from "./selectAttachments.ts";
import { toAttachment } from "./toAttachment.ts";

export const deleteAttachment = async (ctx: TCtx, { id }: { id: string | null }): Promise<TAttachment> => {
  const { trx, actor, now } = ctx;

  if (id === null) {
    throw notFound();
  }

  const row = await trx
    .selectFrom("attachments")
    .select(["id", "record_type", "record_id", "created_by"])
    .where("id", "=", id)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();

  if (!row) {
    throw notFound();
  }

  const { access, canManage } = await readRecordAccess(ctx, { recordType: row.record_type, recordId: row.record_id });
  const isCreator = row.created_by === actor.id;

  if (access === "none" && !isCreator) {
    throw notFound();
  }

  if (access !== "edit" || !(canManage || isCreator)) {
    throw roleForbidden();
  }

  await trx.updateTable("attachments").set({ deleted_at: now, deleted_by: actor.id }).where("id", "=", row.id).execute();

  const read = await selectAttachments(trx).where("a.id", "=", row.id).executeTakeFirstOrThrow();

  return toAttachment(read, false);
};
