import type { TConsumableCreate, TConsumableUpdate, TUsagesPutBody } from "@wrs/contract/consumable";

import { supabase, unwrap } from "@/lib/supabase";

export function listConsumables(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_consumables"), signal);
}

export function createConsumable(body: TConsumableCreate) {
  return unwrap(supabase.rpc("create_consumable", { body }));
}

export function updateConsumable({ id, body }: { id: string; body: TConsumableUpdate }) {
  return unwrap(supabase.rpc("update_consumable", { id, body }));
}

export function putConsumableUsages({ id, body }: { id: string; body: TUsagesPutBody }) {
  return unwrap(supabase.rpc("put_consumable_usages", { id, body }));
}
