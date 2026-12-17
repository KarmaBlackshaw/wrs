import type { TApprovalListQuery } from "@wrs/contract/approval";

import { supabase, unwrap } from "@/lib/supabase";

export function listApprovals(query: TApprovalListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_approvals", { query }), signal);
}
