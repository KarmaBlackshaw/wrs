import { callRpc } from "@/lib/api/callRpc";

export function getDashboard(signal?: AbortSignal) {
  return callRpc("get_dashboard", {}, { signal });
}
