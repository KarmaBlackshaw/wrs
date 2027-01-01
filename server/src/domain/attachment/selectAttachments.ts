import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectAttachments = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("attachments as a")
    .innerJoin("files as f", "f.id", "a.file_id")
    .innerJoin("employees as e", "e.id", "a.created_by")
    .select([
      "a.id",
      "a.record_type as recordType",
      "a.record_id as recordId",
      "a.file_id as fileId",
      "f.original_name as originalName",
      "f.mime",
      "f.size",
      "a.created_by as createdBy",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "a.created_at as createdAt",
      "a.deleted_at as deletedAt",
    ]);
