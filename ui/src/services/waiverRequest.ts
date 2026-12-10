import type { TWaiverRequestCreate, TWaiverRequestRejectBody } from "@wrs/contract/customer";

import { supabase, unwrap } from "@/lib/supabase";

export function createWaiverRequest(body: TWaiverRequestCreate) {
  return unwrap(supabase.rpc("create_waiver_request", { body }));
}

export function approveWaiverRequest(id: string) {
  return unwrap(supabase.rpc("approve_waiver_request", { id }));
}

export function rejectWaiverRequest({ id, body }: { id: string; body: TWaiverRequestRejectBody }) {
  return unwrap(supabase.rpc("reject_waiver_request", { id, body }));
}
