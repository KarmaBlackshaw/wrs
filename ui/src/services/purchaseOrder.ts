import type { TPurchaseOrderCreate, TPurchaseOrderListQuery, TPurchaseOrderUpdate, TPurchaseReceiveBody } from "@wrs/contract/purchaseOrder";

import { callRpc } from "@/lib/api/callRpc";

export function listPurchaseOrders(query: TPurchaseOrderListQuery, signal?: AbortSignal) {
  return callRpc("list_purchase_orders", { query }, { signal });
}

export function getPurchaseOrder(id: string, signal?: AbortSignal) {
  return callRpc("get_purchase_order", { id }, { signal });
}

export function createPurchaseOrder(body: TPurchaseOrderCreate) {
  return callRpc("create_purchase_order", { body });
}

export function updatePurchaseOrder({ id, body }: { id: string; body: TPurchaseOrderUpdate }) {
  return callRpc("update_purchase_order", { id, body });
}

export function sendPurchaseOrder(id: string) {
  return callRpc("send_purchase_order", { id });
}

export function cancelPurchaseOrder(id: string) {
  return callRpc("cancel_purchase_order", { id });
}

export function closePurchaseOrder(id: string) {
  return callRpc("close_purchase_order", { id });
}

export function receivePurchaseOrder({ id, body }: { id: string; body: TPurchaseReceiveBody }) {
  return callRpc("receive_purchase_order", { id, body });
}
