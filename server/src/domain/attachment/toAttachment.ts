import { attachmentRecordTypeSchema, type TAttachment } from "@wrs/contract/attachment";
import { fileMimeSchema } from "@wrs/contract/file";
import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectAttachments } from "./selectAttachments.ts";

type TAttachmentRow = Awaited<ReturnType<ReturnType<typeof selectAttachments>["executeTakeFirstOrThrow"]>>;

export const toAttachment = (
  { id, recordType, recordId, fileId, originalName, mime, size, createdBy, firstName, lastName, createdAt }: TAttachmentRow,
  canRemove: boolean
): TAttachment => ({
  id,
  recordType: attachmentRecordTypeSchema.parse(recordType),
  recordId,
  fileId,
  originalName,
  mime: fileMimeSchema.parse(mime),
  size,
  createdBy,
  createdByName: toFullName({ firstName, lastName }),
  createdAt: createdAt.toISOString(),
  canRemove,
});
