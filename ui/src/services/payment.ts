import type { TPaymentCreate, TPaymentListQuery } from "@wrs/contract/payment";

import { callRpc } from "@/lib/api/callRpc";

export function createPayment(body: TPaymentCreate) {
  return callRpc("create_payment", { body });
}

export function listPayments(query: TPaymentListQuery, signal?: AbortSignal) {
  return callRpc("list_payments", { query }, { signal });
}
