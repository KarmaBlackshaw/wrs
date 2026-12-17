import type { TContainerTypeCode, TContainerTypeUpdate } from "@wrs/contract/container";

import { supabase, unwrap } from "@/lib/supabase";

export function listContainerTypes(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_container_types"), signal);
}

export function updateContainerType({ code, body }: { code: TContainerTypeCode; body: TContainerTypeUpdate }) {
  return unwrap(supabase.rpc("update_container_type", { code, body }));
}
