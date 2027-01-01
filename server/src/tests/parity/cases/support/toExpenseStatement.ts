import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toConsumableId } from "./toConsumableId.ts";
import { toDrawerSessionId } from "./toDrawerSessionId.ts";
import { toExpenseCategoryId } from "./toExpenseCategoryId.ts";
import { toExpenseId } from "./toExpenseId.ts";
import { toSqlText } from "./toSqlText.ts";

type TExpenseSetup = {
  n: number;
  category?: number;
  amount?: number;
  date?: string;
  paidBy?: string;
  source?: "drawer" | "owner";
  session?: number;
  consumable?: number;
  qty?: number;
  refType?: string;
  refId?: string;
  receiptFileId?: string;
  note?: string;
  deletedAt?: string;
  createdAt?: string;
};

export const toExpenseStatement = ({
  n,
  category = 1,
  amount = 100,
  date = "2026-01-01",
  paidBy = OWNER_ID,
  source = "owner",
  session,
  consumable,
  qty,
  refType,
  refId,
  receiptFileId,
  note,
  deletedAt,
  createdAt = SETUP_TIME,
}: TExpenseSetup) =>
  `insert into public.expenses (id, created_at, updated_at, category_id, amount, date, paid_by, source, drawer_session_id, consumable_id, qty,
      ref_type, ref_id, receipt_file_id, note, deleted_at, deleted_by)
    values ('${toExpenseId(n)}', '${createdAt}', '${createdAt}', '${toExpenseCategoryId(category)}', ${amount}, '${date}', '${paidBy}', '${source}',
      ${toSqlText(session === undefined ? undefined : toDrawerSessionId(session))},
      ${toSqlText(consumable === undefined ? undefined : toConsumableId(consumable))}, ${qty ?? "null"},
      ${toSqlText(refType)}, ${toSqlText(refId)}, ${toSqlText(receiptFileId)}, ${toSqlText(note)}, ${toSqlText(deletedAt)},
      ${toSqlText(deletedAt === undefined ? undefined : OWNER_ID)})`;
