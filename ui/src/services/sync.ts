import type { TSyncPushBody } from "@wrs/contract/sync";

import { callRpc } from "@/lib/api/callRpc";

export function pushOps(body: TSyncPushBody) {
  return callRpc("push_ops", { body });
}

export function pullSnapshot(cursor?: string, signal?: AbortSignal) {
  return callRpc("pull_snapshot", { query: { cursor } }, { signal });
}

export function getOfflineFunctions() {
  return callRpc("get_offline_functions", {});
}
