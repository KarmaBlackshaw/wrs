import type { TPurchaseOrderCreate, TPurchaseOrderListQuery, TPurchaseOrderUpdate, TPurchaseReceiveBody } from "@wrs/contract/purchaseOrder";

import { supabase, unwrap } from "@/lib/supabase";

export function listPurchaseOrders(query: TPurchaseOrderListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_purchase_orders", { query }), signal);
}

export function getPurchaseOrder(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_purchase_order", { id }), signal);
}

export function createPurchaseOrder(body: TPurchaseOrderCreate) {
  return unwrap(supabase.rpc("create_purchase_order", { body }));
}

export function updatePurchaseOrder({ id, body }: { id: string; body: TPurchaseOrderUpdate }) {
  return unwrap(supabase.rpc("update_purchase_order", { id, body }));
}

export function sendPurchaseOrder(id: string) {
  return unwrap(supabase.rpc("send_purchase_order", { id }));
}

export function cancelPurchaseOrder(id: string) {
  return unwrap(supabase.rpc("cancel_purchase_order", { id }));
}

export function closePurchaseOrder(id: string) {
  return unwrap(supabase.rpc("close_purchase_order", { id }));
}

export function receivePurchaseOrder({ id, body }: { id: string; body: TPurchaseReceiveBody }) {
  return unwrap(supabase.rpc("receive_purchase_order", { id, body }));
}
