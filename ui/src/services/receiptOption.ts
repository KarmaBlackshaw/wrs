import { supabase, unwrap } from "@/lib/supabase";

export function listReceiptOptions(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_receipt_options"), signal);
}
