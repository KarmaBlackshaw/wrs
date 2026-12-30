import { callRpc } from "@/lib/api/callRpc";

export function getMeSummary(signal?: AbortSignal) {
  return callRpc("get_me_summary", {}, { signal });
}

export function getMyPayslip(runId: string, signal?: AbortSignal) {
  return callRpc("get_my_payslip", { run_id: runId }, { signal });
}
