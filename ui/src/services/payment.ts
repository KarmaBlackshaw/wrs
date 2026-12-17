import type { TPaymentCreate, TPaymentListQuery } from "@wrs/contract/payment";

import { supabase, unwrap } from "@/lib/supabase";

export function createPayment(body: TPaymentCreate) {
  return unwrap(supabase.rpc("create_payment", { body }));
}

export function listPayments(query: TPaymentListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_payments", { query }), signal);
}
