import type { TLoadOutBody, TReceiveBody, TTripListQuery } from "@wrs/contract/trip";

import { supabase, unwrap } from "@/lib/supabase";

export function listTrips(query: TTripListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_trips", { query }), signal);
}

export function getTrip(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_trip", { id }), signal);
}

export function loadOutTrip(body: TLoadOutBody) {
  return unwrap(supabase.rpc("load_out_trip", { body }));
}

export function receiveTrip(id: string, body: TReceiveBody) {
  return unwrap(supabase.rpc("receive_trip", { id, body }));
}

export function reconcileTrip(id: string) {
  return unwrap(supabase.rpc("reconcile_trip", { id }));
}
