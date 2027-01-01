import { randomUUID } from "node:crypto";
import type { TConsumableCreate } from "@wrs/contract/consumable";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readConsumable } from "./readConsumable.ts";

export const createConsumable = async ({ trx, now }: TCtx, { body }: { body: TConsumableCreate }) => {
  const id = randomUUID();

  await trx
    .insertInto("consumables")
    .values({
      id,
      created_at: now,
      name: body.name,
      unit: body.unit,
      kind: body.kind,
      reorder_level: body.reorderLevel,
      interval_liters: body.intervalLiters ?? null,
      interval_days: body.intervalDays ?? null,
    })
    .execute();

  return readConsumable(trx, id);
};
