import type { TDrawerCloseBody, TDrawerOpenBody, TDrawerSessionListQuery } from "@wrs/contract/drawer";

import { callRpc } from "@/lib/api/callRpc";

export function getCurrentDrawer(signal?: AbortSignal) {
  return callRpc("get_current_drawer", {}, { signal });
}

export function openDrawer(body: TDrawerOpenBody) {
  return callRpc("open_drawer", { body });
}

export function closeDrawer(body: TDrawerCloseBody) {
  return callRpc("close_drawer", { body });
}

export function listDrawerSessions(query: TDrawerSessionListQuery, signal?: AbortSignal) {
  return callRpc("list_drawer_sessions", { query }, { signal });
}
