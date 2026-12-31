import type { TRejectBody } from "@wrs/contract/approval";

import { callRpc } from "@/lib/api/callRpc";

export function acceptSyncConflict(id: string) {
  return callRpc("accept_sync_conflict", { id });
}

export function voidSyncConflict({ id, body }: { id: string; body: TRejectBody }) {
  return callRpc("void_sync_conflict", { id, body });
}
