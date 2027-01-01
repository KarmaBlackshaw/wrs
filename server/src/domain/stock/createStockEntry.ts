import type { TStockEntryBody } from "@wrs/contract/consumable";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { lockConsumable } from "../consumable/lockConsumable.ts";
import { addStockEntry } from "./addStockEntry.ts";
import { roundQty } from "./roundQty.ts";
import { selectStockEntries } from "./selectStockEntries.ts";
import { stockOnHand } from "./stockOnHand.ts";
import { toStockEntry } from "./toStockEntry.ts";

export const createStockEntry = async (ctx: TCtx, { body }: { body: TStockEntryBody }) => {
  const { consumableId, kind, reason } = body;

  if (body.kind === "stock_take") {
    const consumable = await lockConsumable(ctx.trx, consumableId);

    if (!consumable) {
      throw referenceNotFound({ message: "Consumable not found.", field: "consumableId" });
    }
  }

  const qty = body.kind === "restock" ? body.qty : roundQty(sql<number>`${body.counted}::numeric - ${stockOnHand(sql.val(consumableId))}`);
  const id = await addStockEntry(ctx, { consumableId, kind, qty, reason });
  const row = await selectStockEntries(ctx.trx).where("s.id", "=", id).executeTakeFirstOrThrow();

  return toStockEntry(row);
};
