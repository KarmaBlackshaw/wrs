import type { TExpenseSource } from "@wrs/contract/expense";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertExpenseOptions = {
  db: Kysely<TDatabase>;
  id: string;
  categoryId: string;
  paidBy: string;
  amount: number;
  source?: TExpenseSource;
  drawerSessionId?: string;
  consumableId?: string;
  qty?: number;
  note?: string;
  date?: string;
  createdAt?: string;
  deletedAt?: string;
};

export const insertExpense = async ({
  db,
  id,
  categoryId,
  paidBy,
  amount,
  source = "owner",
  drawerSessionId,
  consumableId,
  qty,
  note,
  date = "2026-01-01",
  createdAt = "2026-01-01T00:00:00Z",
  deletedAt,
}: TInsertExpenseOptions) => {
  await db
    .insertInto("expenses")
    .values({
      id,
      category_id: categoryId,
      paid_by: paidBy,
      amount,
      source,
      drawer_session_id: drawerSessionId,
      consumable_id: consumableId,
      qty,
      note,
      date,
      created_at: createdAt,
      updated_at: createdAt,
      deleted_at: deletedAt,
      deleted_by: deletedAt === undefined ? undefined : paidBy,
    })
    .execute();
};
