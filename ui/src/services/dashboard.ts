import { supabase, unwrap } from "@/lib/supabase";

export function getDashboard(signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_dashboard"), signal);
}
