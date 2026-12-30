import { callRpc } from "@/lib/api/callRpc";

export function listReceiptOptions(signal?: AbortSignal) {
  return callRpc("list_receipt_options", {}, { signal });
}
