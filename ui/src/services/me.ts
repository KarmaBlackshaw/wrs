import { supabase, unwrap } from "@/lib/supabase";

export function getMeSummary(signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_me_summary"), signal);
}

export function getMyPayslip(runId: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_my_payslip", { run_id: runId }), signal);
}
