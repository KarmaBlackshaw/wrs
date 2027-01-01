import type { TStockEntryListQuery } from "@wrs/contract/consumable";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectStockEntries } from "./selectStockEntries.ts";
import { toStockEntry } from "./toStockEntry.ts";

export const listStockEntries = async ({ trx }: TCtx, { query: { page, pageSize, consumableId } }: { query: TStockEntryListQuery }) => {
  const entries = selectStockEntries(trx);
  const matches = consumableId === undefined ? entries : entries.where("s.consumable_id", "=", consumableId);
  const rows = matches.orderBy("s.created_at", "desc").orderBy("s.id", "desc");
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toStockEntry) };
};
