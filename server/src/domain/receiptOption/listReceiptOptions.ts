import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectReceiptBusinesses } from "./selectReceiptBusinesses.ts";
import { selectReceiptCategories } from "./selectReceiptCategories.ts";
import { selectReceiptTags } from "./selectReceiptTags.ts";

export const listReceiptOptions = async ({ trx }: TCtx) => {
  const businesses = await selectReceiptBusinesses(trx).execute();
  const rows = await selectReceiptCategories(trx).execute();
  const tags = await selectReceiptTags(trx).execute();
  const rowsByParent = Map.groupBy(rows, (row) => row.parentId);
  const topLevel = rowsByParent.get(null) ?? [];

  const categories = topLevel.map(({ id, name, receiptCount }) => {
    const subcategories = rowsByParent.get(id) ?? [];
    const children = subcategories.map((child) => ({ id: child.id, name: child.name, receiptCount: child.receiptCount }));

    return { id, name, receiptCount, children };
  });

  return { businesses, categories, tags };
};
