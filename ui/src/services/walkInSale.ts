import type { TWalkInSaleBody, TWalkInSaleQuoteBody } from "@wrs/contract/sale";

import { supabase, unwrap } from "@/lib/supabase";

export function quoteWalkInSale(body: TWalkInSaleQuoteBody, signal?: AbortSignal) {
  return unwrap(supabase.rpc("quote_walk_in_sale", { body }), signal);
}

export function createWalkInSale(body: TWalkInSaleBody) {
  return unwrap(supabase.rpc("create_walk_in_sale", { body }));
}
