import type { TCtx } from "../../lib/context/makeCtx.ts";
import { addStockEntry } from "../stock/addStockEntry.ts";
import type { TLockedExpense } from "./lockExpense.ts";

export const reverseRestock = async (
  ctx: Pick<TCtx, "trx" | "actor" | "now">,
  { id, consumableId, qty }: Pick<TLockedExpense, "id" | "consumableId" | "qty">
) => {
  if (consumableId == null || qty == null) {
    return;
  }

  await addStockEntry(ctx, { consumableId, kind: "expense_reversal", qty: -qty, refType: "expense", refId: id });
};
