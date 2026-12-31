import type { TStockEntryBody, TStockEntryListQuery } from "@wrs/contract/consumable";

import { callRpc } from "@/lib/api/callRpc";

export function listStockEntries(query: TStockEntryListQuery, signal?: AbortSignal) {
  return callRpc("list_stock_entries", { query }, { signal });
}

export function createStockEntry(body: TStockEntryBody) {
  return callRpc("create_stock_entry", { body });
}
