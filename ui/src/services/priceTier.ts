import type { TPriceTierRemove, TPriceTierSet } from "@wrs/contract/pricing";

import { callRpc } from "@/lib/api/callRpc";

export function listPriceTiers(productId: string, signal?: AbortSignal) {
  return callRpc("list_price_tiers", { product_id: productId }, { signal });
}

export function setPriceTier({ productId, body }: { productId: string; body: TPriceTierSet }) {
  return callRpc("set_price_tier", { product_id: productId, body });
}

export function removePriceTier({ productId, body }: { productId: string; body: TPriceTierRemove }) {
  return callRpc("remove_price_tier", { product_id: productId, body });
}
