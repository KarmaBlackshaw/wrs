import type { TAttachmentRecordType } from "@wrs/contract/attachment";
import { SETUP_TIME } from "./setupTime.ts";

type TAttachmentRowOptions = {
  id: string;
  recordType: TAttachmentRecordType;
  recordId: string;
  fileId: string;
  createdBy: string;
  createdAt?: string;
  deletedAt?: string;
  deletedBy?: string;
};

export const toAttachmentRowStatement = ({
  id,
  recordType,
  recordId,
  fileId,
  createdBy,
  createdAt = SETUP_TIME,
  deletedAt,
  deletedBy,
}: TAttachmentRowOptions) => {
  const deletedAtValue = deletedAt === undefined ? "null" : `'${deletedAt}'`;
  const deletedByValue = deletedBy === undefined ? "null" : `'${deletedBy}'`;

  return `insert into public.attachments (id, record_type, record_id, file_id, created_by, created_at, updated_at, deleted_at, deleted_by) values ('${id}', '${recordType}', '${recordId}', '${fileId}', '${createdBy}', '${createdAt}', '${SETUP_TIME}', ${deletedAtValue}, ${deletedByValue})`;
};
