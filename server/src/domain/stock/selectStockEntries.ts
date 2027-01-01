import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectStockEntries = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("stock_entries as s")
    .innerJoin("consumables as c", "c.id", "s.consumable_id")
    .innerJoin("employees as e", "e.id", "s.created_by")
    .select([
      "s.id",
      "s.consumable_id as consumableId",
      "c.name as consumableName",
      "s.kind",
      "s.qty",
      "s.reason",
      "s.ref_type as refType",
      "s.ref_id as refId",
      "s.created_by as createdBy",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "s.created_at as createdAt",
      "s.updated_at as updatedAt",
    ]);
