import type { TSalesListQuery } from "@wrs/contract/sale";

import { callRpc } from "@/lib/api/callRpc";

export function listSales(query: TSalesListQuery, signal?: AbortSignal) {
  return callRpc("list_sales", { query }, { signal });
}
