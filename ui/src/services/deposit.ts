import type { TDepositListQuery } from "@wrs/contract/deposit";

import { supabase, unwrap } from "@/lib/supabase";

export function listDeposits(query: TDepositListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_deposits", { query }), signal);
}
