import type { TRejectBody } from "@wrs/contract/approval";
import type { TVoidBody } from "@wrs/contract/void";

import { callRpc } from "@/lib/api/callRpc";

export function createVoid(body: TVoidBody) {
  return callRpc("create_void", { body });
}

export function approveVoid(id: string) {
  return callRpc("approve_void", { id });
}

export function rejectVoid({ id, body }: { id: string; body: TRejectBody }) {
  return callRpc("reject_void", { id, body });
}
