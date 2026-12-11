import type { TSyncPushBody } from "@wrs/contract/sync";

import { supabase, unwrap } from "@/lib/supabase";

export function pushOps(body: TSyncPushBody) {
  return unwrap(supabase.rpc("push_ops", { body }));
}

export function pullSnapshot(cursor?: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("pull_snapshot", { query: { cursor } }), signal);
}

export function getOfflineFunctions() {
  return unwrap(supabase.rpc("get_offline_functions"));
}
