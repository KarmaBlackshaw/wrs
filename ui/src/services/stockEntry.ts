import type { TStockEntryBody, TStockEntryListQuery } from "@wrs/contract/consumable";

import { supabase, unwrap } from "@/lib/supabase";

export function listStockEntries(query: TStockEntryListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_stock_entries", { query }), signal);
}

export function createStockEntry(body: TStockEntryBody) {
  return unwrap(supabase.rpc("create_stock_entry", { body }));
}
