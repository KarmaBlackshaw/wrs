import type { TConsumableCreate, TConsumableUpdate, TUsagesPutBody } from "@wrs/contract/consumable";

import { callRpc } from "@/lib/api/callRpc";

export function listConsumables(signal?: AbortSignal) {
  return callRpc("list_consumables", {}, { signal });
}

export function createConsumable(body: TConsumableCreate) {
  return callRpc("create_consumable", { body });
}

export function updateConsumable({ id, body }: { id: string; body: TConsumableUpdate }) {
  return callRpc("update_consumable", { id, body });
}

export function putConsumableUsages({ id, body }: { id: string; body: TUsagesPutBody }) {
  return callRpc("put_consumable_usages", { id, body });
}
