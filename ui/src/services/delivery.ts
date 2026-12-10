import type { TDeliveryListQuery } from "@wrs/contract/trip";

import { supabase, unwrap } from "@/lib/supabase";

export function listDeliveries(query: TDeliveryListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_deliveries", { query }), signal);
}
