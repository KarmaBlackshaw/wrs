import type { TReceiptCreate, TReceiptListQuery, TReceiptUpdate } from "@wrs/contract/receipt";

import { callRpc } from "@/lib/api/callRpc";

export { scanReceipt } from "@/lib/api/receipt";

export function listReceipts(query: TReceiptListQuery, signal?: AbortSignal) {
  return callRpc("list_receipts", { query }, { signal });
}

export function getReceipt(id: string) {
  return callRpc("get_receipt", { id });
}

export function createReceipt(body: TReceiptCreate) {
  return callRpc("create_receipt", { body });
}

export function updateReceipt({ id, body }: { id: string; body: TReceiptUpdate }) {
  return callRpc("update_receipt", { id, body });
}

export function deleteReceipt(id: string) {
  return callRpc("delete_receipt", { id });
}

export function getReceiptReport(query: Omit<TReceiptListQuery, "page" | "pageSize" | "q">) {
  return callRpc("get_receipt_report", { query });
}
