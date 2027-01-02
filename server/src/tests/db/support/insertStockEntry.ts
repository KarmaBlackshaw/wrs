import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertStockEntryOptions = {
  db: Kysely<TDatabase>;
  consumableId: string;
  qty: number;
  refType: string;
  refId: string;
  createdBy: string;
};

export const insertStockEntry = async ({ db, consumableId, qty, refType, refId, createdBy }: TInsertStockEntryOptions) => {
  await db
    .insertInto("stock_entries")
    .values({
      id: randomUUID(),
      consumable_id: consumableId,
      kind: "usage",
      qty,
      ref_type: refType,
      ref_id: refId,
      created_by: createdBy,
      created_at: "2026-03-10T02:00:00.000Z",
    })
    .execute();
};
