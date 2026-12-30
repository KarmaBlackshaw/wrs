import type { TWalkInSaleBody, TWalkInSaleQuoteBody } from "@wrs/contract/sale";

import { callRpc } from "@/lib/api/callRpc";

export function quoteWalkInSale(body: TWalkInSaleQuoteBody, signal?: AbortSignal) {
  return callRpc("quote_walk_in_sale", { body }, { signal });
}

export function createWalkInSale(body: TWalkInSaleBody) {
  return callRpc("create_walk_in_sale", { body });
}
