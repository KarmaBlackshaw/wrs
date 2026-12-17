import type { TSalesListQuery } from "@wrs/contract/sale";

import { supabase, unwrap } from "@/lib/supabase";

export function listSales(query: TSalesListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_sales", { query }), signal);
}
