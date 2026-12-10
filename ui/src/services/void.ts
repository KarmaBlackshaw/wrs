import type { TRejectBody } from "@wrs/contract/approval";
import type { TVoidBody } from "@wrs/contract/void";

import { supabase, unwrap } from "@/lib/supabase";

export function createVoid(body: TVoidBody) {
  return unwrap(supabase.rpc("create_void", { body }));
}

export function approveVoid(id: string) {
  return unwrap(supabase.rpc("approve_void", { id }));
}

export function rejectVoid({ id, body }: { id: string; body: TRejectBody }) {
  return unwrap(supabase.rpc("reject_void", { id, body }));
}
