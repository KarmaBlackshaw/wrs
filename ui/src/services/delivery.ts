import type { TDeliveryListQuery } from "@wrs/contract/trip";

import { callRpc } from "@/lib/api/callRpc";

export function listDeliveries(query: TDeliveryListQuery, signal?: AbortSignal) {
  return callRpc("list_deliveries", { query }, { signal });
}
