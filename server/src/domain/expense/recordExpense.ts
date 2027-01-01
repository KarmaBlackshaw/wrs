import { randomUUID } from "node:crypto";
import type { TExpenseCreate } from "@wrs/contract/expense";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { addStockEntry } from "../stock/addStockEntry.ts";
import { assertExpenseReferences } from "./assertExpenseReferences.ts";

export const recordExpense = async (
  ctx: Pick<TCtx, "trx" | "actor" | "now">,
  { body, drawerSessionId }: { body: TExpenseCreate; drawerSessionId?: string }
) => {
  const { trx, actor, now } = ctx;
  const { categoryId, amount, note, consumableId, qty, receiptFileId } = body;
  await assertExpenseReferences(trx, body);
  const id = randomUUID();

  if (consumableId != null && qty != null) {
    await addStockEntry(ctx, { consumableId, kind: "restock", qty, refType: "expense", refId: id });
  }

  await trx
    .insertInto("expenses")
    .values({
      id,
      created_at: now,
      category_id: categoryId,
      amount,
      date: manilaDate(now),
      paid_by: actor.id,
      source: drawerSessionId == null ? "owner" : "drawer",
      drawer_session_id: drawerSessionId ?? null,
      receipt_file_id: receiptFileId ?? null,
      note: note ?? null,
      consumable_id: consumableId ?? null,
      qty: qty ?? null,
    })
    .execute();

  return id;
};
