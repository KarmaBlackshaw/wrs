import type { TPayAdjustmentBody, TPayLineDaysBody, TPayRunCreate, TShortageDismissBody, TShortageExcludeBody } from "@wrs/contract/payroll";

import { callRpc } from "@/lib/api/callRpc";

export function listPayRuns(signal?: AbortSignal) {
  return callRpc("list_pay_runs", {}, { signal });
}

export function createPayRun(body: TPayRunCreate) {
  return callRpc("create_pay_run", { body });
}

export function getPayRun(id: string, signal?: AbortSignal) {
  return callRpc("get_pay_run", { id }, { signal });
}

export function updatePayLineDays({ id, employeeId, body }: { id: string; employeeId: string; body: TPayLineDaysBody }) {
  return callRpc("update_pay_line_days", { id, employee_id: employeeId, body });
}

export function addPayAdjustment({ id, body }: { id: string; body: TPayAdjustmentBody }) {
  return callRpc("add_pay_adjustment", { id, body });
}

export function recomputePayRun(id: string) {
  return callRpc("recompute_pay_run", { id });
}

export function finalizePayRun(id: string) {
  return callRpc("finalize_pay_run", { id });
}

export function excludePayRunShortage({ id, shortageId, body }: { id: string; shortageId: string; body: TShortageExcludeBody }) {
  return callRpc("exclude_pay_run_shortage", { id, shortage_id: shortageId, body });
}

export function dismissPayRunShortage({ id, shortageId, body }: { id: string; shortageId: string; body: TShortageDismissBody }) {
  return callRpc("dismiss_pay_run_shortage", { id, shortage_id: shortageId, body });
}
