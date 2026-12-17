import type { TCreditAdjustmentCreate, TLedgerQuery, TReceivableListQuery, TReceivablePaymentCreate, TStatementQuery } from "@wrs/contract/receivable";

import { supabase, unwrap } from "@/lib/supabase";

export function listReceivables(query: TReceivableListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_receivables", { query }), signal);
}

export function getCustomerLedger({ id, query }: { id: string; query: TLedgerQuery }, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_customer_ledger", { id, query }), signal);
}

export function getCustomerStatement({ id, query }: { id: string; query: TStatementQuery }) {
  return unwrap(supabase.rpc("get_customer_statement", { id, query }));
}

export function recordReceivablePayment(body: TReceivablePaymentCreate) {
  return unwrap(supabase.rpc("record_receivable_payment", { body }));
}

export function createCreditAdjustment(body: TCreditAdjustmentCreate) {
  return unwrap(supabase.rpc("create_credit_adjustment", { body }));
}
