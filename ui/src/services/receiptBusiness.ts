import type { TReceiptName } from "@wrs/contract/receipt";

import { supabase, unwrap } from "@/lib/supabase";

export function createReceiptBusiness(body: TReceiptName) {
  return unwrap(supabase.rpc("create_receipt_business", { body }));
}

export function updateReceiptBusiness({ id, body }: { id: string; body: TReceiptName }) {
  return unwrap(supabase.rpc("update_receipt_business", { id, body }));
}

export function deleteReceiptBusiness(id: string) {
  return unwrap(supabase.rpc("delete_receipt_business", { id }));
}
