import type { TDrawerCloseBody, TDrawerOpenBody, TDrawerSessionListQuery } from "@wrs/contract/drawer";

import { supabase, unwrap } from "@/lib/supabase";

export function getCurrentDrawer(signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_current_drawer"), signal);
}

export function openDrawer(body: TDrawerOpenBody) {
  return unwrap(supabase.rpc("open_drawer", { body }));
}

export function closeDrawer(body: TDrawerCloseBody) {
  return unwrap(supabase.rpc("close_drawer", { body }));
}

export function listDrawerSessions(query: TDrawerSessionListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_drawer_sessions", { query }), signal);
}
