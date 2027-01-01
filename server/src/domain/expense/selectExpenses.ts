import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectExpenses = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("expenses as x")
    .innerJoin("expense_categories as c", "c.id", "x.category_id")
    .innerJoin("employees as e", "e.id", "x.paid_by")
    .select([
      "x.id",
      "x.category_id as categoryId",
      "c.name as categoryName",
      "x.amount",
      "x.date",
      "x.paid_by as paidBy",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "x.source",
      "x.drawer_session_id as drawerSessionId",
      "x.receipt_file_id as receiptFileId",
      "x.note",
      "x.consumable_id as consumableId",
      "x.qty",
      "x.ref_type as refType",
      "x.ref_id as refId",
      "x.deleted_at as deletedAt",
      "x.deleted_by as deletedBy",
      "x.created_at as createdAt",
      "x.updated_at as updatedAt",
    ]);
