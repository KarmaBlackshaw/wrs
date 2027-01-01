import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockExpense } from "./lockExpense.ts";
import { readExpense } from "./readExpense.ts";
import { reverseRestock } from "./reverseRestock.ts";

export const deleteExpense = async (ctx: TCtx, { id }: { id: string | null }) => {
  const { trx, actor, now } = ctx;
  const current = await lockExpense(trx, id);
  await reverseRestock(ctx, current);
  await trx.updateTable("expenses").set({ deleted_at: now, deleted_by: actor.id }).where("id", "=", current.id).execute();

  return readExpense(trx, current.id);
};
