import type { TPriceTierRemove, TPriceTierSet } from "@wrs/contract/pricing";

import { supabase, unwrap } from "@/lib/supabase";

export function listPriceTiers(productId: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_price_tiers", { product_id: productId }), signal);
}

export function setPriceTier({ productId, body }: { productId: string; body: TPriceTierSet }) {
  return unwrap(supabase.rpc("set_price_tier", { product_id: productId, body }));
}

export function removePriceTier({ productId, body }: { productId: string; body: TPriceTierRemove }) {
  return unwrap(supabase.rpc("remove_price_tier", { product_id: productId, body }));
}
