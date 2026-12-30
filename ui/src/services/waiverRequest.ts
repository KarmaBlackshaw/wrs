import type { TWaiverRequestCreate, TWaiverRequestRejectBody } from "@wrs/contract/customer";

import { callRpc } from "@/lib/api/callRpc";

export function createWaiverRequest(body: TWaiverRequestCreate) {
  return callRpc("create_waiver_request", { body });
}

export function approveWaiverRequest(id: string) {
  return callRpc("approve_waiver_request", { id });
}

export function rejectWaiverRequest({ id, body }: { id: string; body: TWaiverRequestRejectBody }) {
  return callRpc("reject_waiver_request", { id, body });
}
