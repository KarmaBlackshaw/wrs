import type { TRejectBody } from "@wrs/contract/approval";
import type { TLoanListQuery, TLoanReleaseBody, TLoanRequest } from "@wrs/contract/loan";

import { supabase, unwrap } from "@/lib/supabase";

export function requestLoan(body: TLoanRequest) {
  return unwrap(supabase.rpc("request_loan", { body }));
}

export function listLoans(query: TLoanListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_loans", { query }), signal);
}

export function getLoanSchedule(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_loan_schedule", { id }), signal);
}

export function releaseLoan({ id, body }: { id: string; body: TLoanReleaseBody }) {
  return unwrap(supabase.rpc("release_loan", { id, body }));
}

export function rejectLoan({ id, body }: { id: string; body: TRejectBody }) {
  return unwrap(supabase.rpc("reject_loan", { id, body }));
}
