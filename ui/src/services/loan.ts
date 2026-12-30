import type { TRejectBody } from "@wrs/contract/approval";
import type { TLoanListQuery, TLoanReleaseBody, TLoanRequest } from "@wrs/contract/loan";

import { callRpc } from "@/lib/api/callRpc";

export function requestLoan(body: TLoanRequest) {
  return callRpc("request_loan", { body });
}

export function listLoans(query: TLoanListQuery, signal?: AbortSignal) {
  return callRpc("list_loans", { query }, { signal });
}

export function getLoanSchedule(id: string, signal?: AbortSignal) {
  return callRpc("get_loan_schedule", { id }, { signal });
}

export function releaseLoan({ id, body }: { id: string; body: TLoanReleaseBody }) {
  return callRpc("release_loan", { id, body });
}

export function rejectLoan({ id, body }: { id: string; body: TRejectBody }) {
  return callRpc("reject_loan", { id, body });
}
