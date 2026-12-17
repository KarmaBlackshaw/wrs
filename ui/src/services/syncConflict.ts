import type { TRejectBody } from "@wrs/contract/approval";

import { supabase, unwrap } from "@/lib/supabase";

export function acceptSyncConflict(id: string) {
  return unwrap(supabase.rpc("accept_sync_conflict", { id }));
}

export function voidSyncConflict({ id, body }: { id: string; body: TRejectBody }) {
  return unwrap(supabase.rpc("void_sync_conflict", { id, body }));
}
