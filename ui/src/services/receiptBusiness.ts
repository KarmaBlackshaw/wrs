import type { TReceiptName } from "@wrs/contract/receipt";

import { callRpc } from "@/lib/api/callRpc";

export function createReceiptBusiness(body: TReceiptName) {
  return callRpc("create_receipt_business", { body });
}

export function updateReceiptBusiness({ id, body }: { id: string; body: TReceiptName }) {
  return callRpc("update_receipt_business", { id, body });
}

export function deleteReceiptBusiness(id: string) {
  return callRpc("delete_receipt_business", { id });
}
