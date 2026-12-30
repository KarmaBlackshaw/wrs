import type { TRoleBody, TRoleListQuery, TRoleUpdate } from "@wrs/contract/role";

import { callRpc } from "@/lib/api/callRpc";

export function listRoles(query: TRoleListQuery, signal?: AbortSignal) {
  return callRpc("list_roles", { query }, { signal });
}

export function listRoleOptions(signal?: AbortSignal) {
  return callRpc("list_role_options", {}, { signal });
}

export function getRole(id: string, signal?: AbortSignal) {
  return callRpc("get_role", { id }, { signal });
}

export function createRole(body: TRoleBody) {
  return callRpc("create_role", { body });
}

export function updateRole(id: string, body: TRoleUpdate) {
  return callRpc("update_role", { id, body });
}

export function deleteRole(id: string) {
  return callRpc("delete_role", { id });
}
