import type { TContainerCountBody, TContainerCountListQuery, THoldingListQuery, TMovementCreate, TMovementListQuery } from "@wrs/contract/container";

import { supabase, unwrap } from "@/lib/supabase";

export function listHoldings(query: THoldingListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_holdings", { query }), signal);
}

export function listMovements(query: TMovementListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_movements", { query }), signal);
}

export function createMovement(body: TMovementCreate) {
  return unwrap(supabase.rpc("create_movement", { body }));
}

export function listCounts(query: TContainerCountListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_counts", { query }), signal);
}

export function createCounts(body: TContainerCountBody) {
  return unwrap(supabase.rpc("create_counts", { body }));
}
