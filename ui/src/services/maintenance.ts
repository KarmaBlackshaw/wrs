import type { TMaintenanceLogBody } from "@wrs/contract/maintenance";

import { callRpc } from "@/lib/api/callRpc";

export function listMaintenance(signal?: AbortSignal) {
  return callRpc("list_maintenance", {}, { signal });
}

export function createMaintenanceLog(body: TMaintenanceLogBody) {
  return callRpc("create_maintenance_log", { body });
}
