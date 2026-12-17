import type { TPayAdjustmentBody, TPayLineDaysBody, TPayRunCreate, TShortageDismissBody, TShortageExcludeBody } from "@wrs/contract/payroll";

import { supabase, unwrap } from "@/lib/supabase";

export function listPayRuns(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_pay_runs"), signal);
}

export function createPayRun(body: TPayRunCreate) {
  return unwrap(supabase.rpc("create_pay_run", { body }));
}

export function getPayRun(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_pay_run", { id }), signal);
}

export function updatePayLineDays({ id, employeeId, body }: { id: string; employeeId: string; body: TPayLineDaysBody }) {
  return unwrap(supabase.rpc("update_pay_line_days", { id, employee_id: employeeId, body }));
}

export function addPayAdjustment({ id, body }: { id: string; body: TPayAdjustmentBody }) {
  return unwrap(supabase.rpc("add_pay_adjustment", { id, body }));
}

export function recomputePayRun(id: string) {
  return unwrap(supabase.rpc("recompute_pay_run", { id }));
}

export function finalizePayRun(id: string) {
  return unwrap(supabase.rpc("finalize_pay_run", { id }));
}

export function excludePayRunShortage({ id, shortageId, body }: { id: string; shortageId: string; body: TShortageExcludeBody }) {
  return unwrap(supabase.rpc("exclude_pay_run_shortage", { id, shortage_id: shortageId, body }));
}

export function dismissPayRunShortage({ id, shortageId, body }: { id: string; shortageId: string; body: TShortageDismissBody }) {
  return unwrap(supabase.rpc("dismiss_pay_run_shortage", { id, shortage_id: shortageId, body }));
}
