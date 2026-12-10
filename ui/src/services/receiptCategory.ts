import type { TReceiptCategoryCreate, TReceiptName } from "@wrs/contract/receipt";

import { supabase, unwrap } from "@/lib/supabase";

export function createReceiptCategory(body: TReceiptCategoryCreate) {
  return unwrap(supabase.rpc("create_receipt_category", { body }));
}

export function updateReceiptCategory({ id, body }: { id: string; body: TReceiptName }) {
  return unwrap(supabase.rpc("update_receipt_category", { id, body }));
}

export function deleteReceiptCategory(id: string) {
  return unwrap(supabase.rpc("delete_receipt_category", { id }));
}
