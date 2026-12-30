import type { TCustomerPriceRemove, TCustomerPriceSet, TCustomerTypeSet } from "@wrs/contract/pricing";

import { callRpc } from "@/lib/api/callRpc";

export function getCustomerPricing(customerId: string, signal?: AbortSignal) {
  return callRpc("get_customer_pricing", { customer_id: customerId }, { signal });
}

export function setCustomerType({ customerId, body }: { customerId: string; body: TCustomerTypeSet }) {
  return callRpc("set_customer_type", { customer_id: customerId, body });
}

export function setCustomerPrice({ customerId, body }: { customerId: string; body: TCustomerPriceSet }) {
  return callRpc("set_customer_price", { customer_id: customerId, body });
}

export function removeCustomerPrice({ customerId, body }: { customerId: string; body: TCustomerPriceRemove }) {
  return callRpc("remove_customer_price", { customer_id: customerId, body });
}
