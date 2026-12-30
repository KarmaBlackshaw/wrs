import type { TDepositListQuery } from "@wrs/contract/deposit";

import { callRpc } from "@/lib/api/callRpc";

export function listDeposits(query: TDepositListQuery, signal?: AbortSignal) {
  return callRpc("list_deposits", { query }, { signal });
}
