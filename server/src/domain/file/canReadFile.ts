import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readRecordAccess } from "../attachment/readRecordAccess.ts";

type TFileTarget = { id: string; uploadedBy: string | null };

export const canReadFile = async (ctx: TCtx, { id, uploadedBy }: TFileTarget) => {
  if (uploadedBy === ctx.actor.id) {
    return true;
  }

  const { rows } = await sql<{ isExpenseReceipt: boolean; isLoanAuthorization: boolean; isLabTest: boolean; isReceipt: boolean; isRegistered: boolean }>`
    select
      exists (select from expenses  where receipt_file_id = ${id})       as "isExpenseReceipt",
      exists (select from loans     where authorization_file_id = ${id}) as "isLoanAuthorization",
      exists (select from lab_tests where file_id = ${id})               as "isLabTest",
      exists (select from receipts  where file_id = ${id})               as "isReceipt",
      exists (select from files     where id = ${id})                    as "isRegistered"
  `.execute(ctx.trx);
  const [links] = rows;

  const isLinkedRead =
    (ctx.can("expenses.view") && links?.isExpenseReceipt === true) ||
    (ctx.can("payroll.view") && links?.isLoanAuthorization === true) ||
    (ctx.can("inventory.view") && links?.isLabTest === true) ||
    (ctx.can("receipts.view") && links?.isReceipt === true) ||
    (ctx.can("receipts.manage") && links?.isRegistered === false);

  if (isLinkedRead) {
    return true;
  }

  const attachments = await ctx.trx
    .selectFrom("attachments")
    .select(["record_type", "record_id", "created_by", "deleted_at"])
    .where("file_id", "=", id)
    .execute();

  for (const attachment of attachments) {
    const { access, canManage } = await readRecordAccess(ctx, { recordType: attachment.record_type, recordId: attachment.record_id });
    const isLive = attachment.deleted_at === null;
    const isCreator = attachment.created_by === ctx.actor.id;

    if (canManage || (isLive && (isCreator || access !== "none"))) {
      return true;
    }
  }

  return false;
};
