import type { TReceiptCategoryCreate, TReceiptName } from "@wrs/contract/receipt";

import { callRpc } from "@/lib/api/callRpc";

export function createReceiptCategory(body: TReceiptCategoryCreate) {
  return callRpc("create_receipt_category", { body });
}

export function updateReceiptCategory({ id, body }: { id: string; body: TReceiptName }) {
  return callRpc("update_receipt_category", { id, body });
}

export function deleteReceiptCategory(id: string) {
  return callRpc("delete_receipt_category", { id });
}
