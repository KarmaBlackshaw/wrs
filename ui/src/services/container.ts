import type { TContainerCountBody, TContainerCountListQuery, THoldingListQuery, TMovementCreate, TMovementListQuery } from "@wrs/contract/container";

import { callRpc } from "@/lib/api/callRpc";

export function listHoldings(query: THoldingListQuery, signal?: AbortSignal) {
  return callRpc("list_holdings", { query }, { signal });
}

export function listMovements(query: TMovementListQuery, signal?: AbortSignal) {
  return callRpc("list_movements", { query }, { signal });
}

export function createMovement(body: TMovementCreate) {
  return callRpc("create_movement", { body });
}

export function listCounts(query: TContainerCountListQuery, signal?: AbortSignal) {
  return callRpc("list_counts", { query }, { signal });
}

export function createCounts(body: TContainerCountBody) {
  return callRpc("create_counts", { body });
}
