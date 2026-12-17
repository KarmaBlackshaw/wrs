import type { TReceiptName } from "@wrs/contract/receipt";

import { supabase, unwrap } from "@/lib/supabase";

export function createReceiptTag(body: TReceiptName) {
  return unwrap(supabase.rpc("create_receipt_tag", { body }));
}

export function updateReceiptTag({ id, body }: { id: string; body: TReceiptName }) {
  return unwrap(supabase.rpc("update_receipt_tag", { id, body }));
}

export function deleteReceiptTag(id: string) {
  return unwrap(supabase.rpc("delete_receipt_tag", { id }));
}
