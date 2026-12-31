import type { TReceiptName } from "@wrs/contract/receipt";

import { callRpc } from "@/lib/api/callRpc";

export function createReceiptTag(body: TReceiptName) {
  return callRpc("create_receipt_tag", { body });
}

export function updateReceiptTag({ id, body }: { id: string; body: TReceiptName }) {
  return callRpc("update_receipt_tag", { id, body });
}

export function deleteReceiptTag(id: string) {
  return callRpc("delete_receipt_tag", { id });
}
