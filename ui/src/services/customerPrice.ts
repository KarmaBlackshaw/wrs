import type { TCustomerPriceRemove, TCustomerPriceSet, TCustomerTypeSet } from "@wrs/contract/pricing";

import { supabase, unwrap } from "@/lib/supabase";

export function getCustomerPricing(customerId: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_customer_pricing", { customer_id: customerId }), signal);
}

export function setCustomerType({ customerId, body }: { customerId: string; body: TCustomerTypeSet }) {
  return unwrap(supabase.rpc("set_customer_type", { customer_id: customerId, body }));
}

export function setCustomerPrice({ customerId, body }: { customerId: string; body: TCustomerPriceSet }) {
  return unwrap(supabase.rpc("set_customer_price", { customer_id: customerId, body }));
}

export function removeCustomerPrice({ customerId, body }: { customerId: string; body: TCustomerPriceRemove }) {
  return unwrap(supabase.rpc("remove_customer_price", { customer_id: customerId, body }));
}
