import type { TConsumableKind } from "@wrs/contract/consumable";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertConsumableOptions = {
  db: Kysely<TDatabase>;
  id: string;
  name: string;
  reorderLevel?: number;
  kind?: TConsumableKind;
  intervalLiters?: number;
  intervalDays?: number;
  unit?: string;
  createdAt?: string;
};

export const insertConsumable = async (options: TInsertConsumableOptions) => {
  const { db, id, name, reorderLevel, kind = "general", intervalLiters, intervalDays, unit = "pc", createdAt = CREATED_AT } = options;

  await db
    .insertInto("consumables")
    .values({
      id,
      name,
      unit,
      kind,
      reorder_level: reorderLevel,
      interval_liters: intervalLiters,
      interval_days: intervalDays,
      created_at: createdAt,
      updated_at: createdAt,
    })
    .execute();
};
