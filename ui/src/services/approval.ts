import type { TApprovalListQuery } from "@wrs/contract/approval";

import { callRpc } from "@/lib/api/callRpc";

export function listApprovals(query: TApprovalListQuery, signal?: AbortSignal) {
  return callRpc("list_approvals", { query }, { signal });
}
