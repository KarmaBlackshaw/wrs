import type { TExpenseUpdate } from "@wrs/contract/expense";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { addStockEntry } from "../stock/addStockEntry.ts";
import { assertAmountEditable } from "./assertAmountEditable.ts";
import { assertExpenseReferences } from "./assertExpenseReferences.ts";
import { lockExpense } from "./lockExpense.ts";
import { readExpense } from "./readExpense.ts";
import { reverseRestock } from "./reverseRestock.ts";

export const updateExpense = async (ctx: TCtx, { id, body }: { id: string | null; body: TExpenseUpdate }) => {
  const { trx } = ctx;
  const current = await lockExpense(trx, id);
  const nextAmount = body.amount ?? current.amount;
  const nextConsumableId = body.consumableId?.toLowerCase() ?? current.consumableId;
  const nextQty = body.qty ?? current.qty;
  const isRestockChanged = nextConsumableId !== current.consumableId || nextQty !== current.qty;

  if (isRestockChanged || nextAmount !== current.amount) {
    await assertAmountEditable(trx, current);
  }

  if ((nextConsumableId == null) !== (nextQty == null)) {
    throw new DomainError({
      statusCode: 422,
      code: "validation",
      message: "Consumable and qty go together.",
      details: { field: nextConsumableId == null ? "consumableId" : "qty" },
    });
  }

  await assertExpenseReferences(trx, body);

  if (isRestockChanged) {
    await reverseRestock(ctx, current);

    if (nextConsumableId != null && nextQty != null) {
      await addStockEntry(ctx, { consumableId: nextConsumableId, kind: "restock", qty: nextQty, refType: "expense", refId: current.id });
    }
  }

  if (Object.keys(body).length > 0) {
    await trx
      .updateTable("expenses")
      .set({
        category_id: body.categoryId,
        amount: body.amount,
        note: body.note,
        consumable_id: body.consumableId,
        qty: body.qty,
        receipt_file_id: body.receiptFileId,
      })
      .where("id", "=", current.id)
      .execute();
  }

  return readExpense(trx, current.id);
};
