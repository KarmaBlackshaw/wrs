import type { TMaintenanceLogBody } from "@wrs/contract/maintenance";

import { supabase, unwrap } from "@/lib/supabase";

export function listMaintenance(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_maintenance"), signal);
}

export function createMaintenanceLog(body: TMaintenanceLogBody) {
  return unwrap(supabase.rpc("create_maintenance_log", { body }));
}
