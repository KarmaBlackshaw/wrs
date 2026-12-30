import type { TLoadOutBody, TReceiveBody, TTripListQuery } from "@wrs/contract/trip";

import { callRpc } from "@/lib/api/callRpc";

export function listTrips(query: TTripListQuery, signal?: AbortSignal) {
  return callRpc("list_trips", { query }, { signal });
}

export function getTrip(id: string, signal?: AbortSignal) {
  return callRpc("get_trip", { id }, { signal });
}

export function loadOutTrip(body: TLoadOutBody) {
  return callRpc("load_out_trip", { body });
}

export function receiveTrip(id: string, body: TReceiveBody) {
  return callRpc("receive_trip", { id, body });
}

export function reconcileTrip(id: string) {
  return callRpc("reconcile_trip", { id });
}
