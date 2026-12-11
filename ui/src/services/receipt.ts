import type { TReceiptCreate, TReceiptListQuery, TReceiptScan, TReceiptUpdate } from "@wrs/contract/receipt";

import { supabase, unwrap, unwrapFunction } from "@/lib/supabase";

export function listReceipts(query: TReceiptListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_receipts", { query }), signal);
}

export function getReceipt(id: string) {
  return unwrap(supabase.rpc("get_receipt", { id }));
}

export function createReceipt(body: TReceiptCreate) {
  return unwrap(supabase.rpc("create_receipt", { body }));
}

export function updateReceipt({ id, body }: { id: string; body: TReceiptUpdate }) {
  return unwrap(supabase.rpc("update_receipt", { id, body }));
}

export function deleteReceipt(id: string) {
  return unwrap(supabase.rpc("delete_receipt", { id }));
}

export function getReceiptReport(query: Omit<TReceiptListQuery, "page" | "pageSize" | "q">) {
  return unwrap(supabase.rpc("get_receipt_report", { query }));
}

export function scanReceipt(fileId: string): Promise<TReceiptScan> {
  return unwrapFunction(supabase.functions.invoke<TReceiptScan>("scan-receipt", { body: { fileId } }));
}
