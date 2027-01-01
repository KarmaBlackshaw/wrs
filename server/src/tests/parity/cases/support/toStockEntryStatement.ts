import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toConsumableId } from "./toConsumableId.ts";
import { toStockEntryId } from "./toStockEntryId.ts";

type TStockEntrySetup = {
  n: number;
  consumable?: number;
  kind?: "restock" | "stock_take" | "usage" | "maintenance" | "void" | "expense_reversal";
  qty?: number;
  reason?: string;
  refType?: string;
  refId?: string;
  createdBy?: string;
  createdAt?: string;
};

const toSqlText = (value?: string) => (value === undefined ? "null" : `'${value}'`);

export const toStockEntryStatement = ({
  n,
  consumable = 1,
  kind = "restock",
  qty = 1,
  reason,
  refType,
  refId,
  createdBy = OWNER_ID,
  createdAt = SETUP_TIME,
}: TStockEntrySetup) =>
  `insert into public.stock_entries (id, created_at, updated_at, consumable_id, kind, qty, reason, ref_type, ref_id, created_by)
    values ('${toStockEntryId(n)}', '${createdAt}', '${createdAt}', '${toConsumableId(consumable)}', '${kind}', ${qty},
      ${toSqlText(reason)}, ${toSqlText(refType)}, ${toSqlText(refId)}, '${createdBy}')`;
