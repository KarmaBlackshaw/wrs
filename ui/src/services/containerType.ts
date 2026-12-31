import type { TContainerTypeCode, TContainerTypeUpdate } from "@wrs/contract/container";

import { callRpc } from "@/lib/api/callRpc";

export function listContainerTypes(signal?: AbortSignal) {
  return callRpc("list_container_types", {}, { signal });
}

export function updateContainerType({ code, body }: { code: TContainerTypeCode; body: TContainerTypeUpdate }) {
  return callRpc("update_container_type", { code, body });
}
