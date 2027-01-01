import type { TCtx } from "../../lib/context/makeCtx.ts";

export const listExpenseCategories = async ({ trx }: TCtx) => {
  const categories = await trx
    .selectFrom("expense_categories")
    .select(["id", "name", "active", "created_at as createdAt", "updated_at as updatedAt"])
    .orderBy("name", (order) => order.collate("und-x-icu"))
    .orderBy("id")
    .execute();

  return categories.map(({ createdAt, updatedAt, ...category }) => ({
    ...category,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  }));
};
