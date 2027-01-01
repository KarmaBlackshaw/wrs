import { randomUUID } from "node:crypto";
import type { TStockEntryKind } from "@wrs/contract/consumable";
import type { Expression } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

type TNewStockEntry = { consumableId: string; kind: TStockEntryKind; qty: number | Expression<number>; reason?: string; refType?: string; refId?: string };

export const addStockEntry = async (
  { trx, actor, now }: Pick<TCtx, "trx" | "actor" | "now">,
  { consumableId, kind, qty, reason, refType, refId }: TNewStockEntry
) => {
  const consumable = await trx.selectFrom("consumables").select("id").where("id", "=", consumableId).executeTakeFirst();

  if (!consumable) {
    throw referenceNotFound({ message: "Consumable not found.", field: "consumableId" });
  }

  const id = randomUUID();

  await trx
    .insertInto("stock_entries")
    .values({
      id,
      created_at: now,
      consumable_id: consumableId,
      kind,
      qty,
      reason: reason ?? null,
      ref_type: refType ?? null,
      ref_id: refId ?? null,
      created_by: actor.id,
    })
    .execute();

  return id;
};
