import type { TConsumableUpdate } from "@wrs/contract/consumable";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { consumableNotFound } from "../../lib/errors/consumableNotFound.ts";
import { lockConsumable } from "./lockConsumable.ts";
import { readConsumable } from "./readConsumable.ts";

export const updateConsumable = async ({ trx }: TCtx, { id, body }: { id: string | null; body: TConsumableUpdate }) => {
  const consumable = await lockConsumable(trx, id);

  if (!consumable) {
    throw consumableNotFound(id);
  }

  if (Object.keys(body).length > 0) {
    await trx
      .updateTable("consumables")
      .set({
        name: body.name,
        unit: body.unit,
        kind: body.kind,
        reorder_level: body.reorderLevel,
        interval_liters: body.intervalLiters,
        interval_days: body.intervalDays,
      })
      .where("id", "=", consumable.id)
      .execute();
  }

  return readConsumable(trx, consumable.id);
};
