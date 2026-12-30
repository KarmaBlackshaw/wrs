import type { TCreditAdjustmentCreate, TLedgerQuery, TReceivableListQuery, TReceivablePaymentCreate, TStatementQuery } from "@wrs/contract/receivable";

import { callRpc } from "@/lib/api/callRpc";

export function listReceivables(query: TReceivableListQuery, signal?: AbortSignal) {
  return callRpc("list_receivables", { query }, { signal });
}

export function getCustomerLedger({ id, query }: { id: string; query: TLedgerQuery }, signal?: AbortSignal) {
  return callRpc("get_customer_ledger", { id, query }, { signal });
}

export function getCustomerStatement({ id, query }: { id: string; query: TStatementQuery }) {
  return callRpc("get_customer_statement", { id, query });
}

export function recordReceivablePayment(body: TReceivablePaymentCreate) {
  return callRpc("record_receivable_payment", { body });
}

export function createCreditAdjustment(body: TCreditAdjustmentCreate) {
  return callRpc("create_credit_adjustment", { body });
}
