import type { TRoleBody, TRoleListQuery, TRoleUpdate } from "@wrs/contract/role";

import { supabase, unwrap } from "@/lib/supabase";

export function listRoles(query: TRoleListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_roles", { query }), signal);
}

export function listRoleOptions(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_role_options"), signal);
}

export function getRole(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_role", { id }), signal);
}

export function createRole(body: TRoleBody) {
  return unwrap(supabase.rpc("create_role", { body }));
}

export function updateRole(id: string, body: TRoleUpdate) {
  return unwrap(supabase.rpc("update_role", { id, body }));
}

export function deleteRole(id: string) {
  return unwrap(supabase.rpc("delete_role", { id }));
}
