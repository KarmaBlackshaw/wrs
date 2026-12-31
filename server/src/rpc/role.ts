import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createRole } from "../domain/role/createRole.ts";
import { deleteRole } from "../domain/role/deleteRole.ts";
import { getRole } from "../domain/role/getRole.ts";
import { listRoleOptions } from "../domain/role/listRoleOptions.ts";
import { listRoles } from "../domain/role/listRoles.ts";
import { updateRole } from "../domain/role/updateRole.ts";
import { defineLateBodyRpc } from "./defineLateBodyRpc.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const roleRpc = {
  list_roles: defineRpc(rpcContract.list_roles, {
    access: { kind: "anyOf", permissions: ["staff.view"] },
    handle: listRoles,
  }),
  list_role_options: defineRpc(rpcContract.list_role_options, {
    access: { kind: "anyOf", permissions: ["staff.view"] },
    handle: listRoleOptions,
  }),
  get_role: defineRpc(rpcContract.get_role, {
    access: { kind: "anyOf", permissions: ["staff.view"] },
    handle: getRole,
  }),
  create_role: defineRpc(rpcContract.create_role, {
    access: { kind: "anyOf", permissions: ["staff.roles"] },
    handle: createRole,
  }),
  update_role: defineLateBodyRpc(rpcContract.update_role, {
    access: { kind: "anyOf", permissions: ["staff.roles"] },
    handle: updateRole,
  }),
  delete_role: defineRpc(rpcContract.delete_role, {
    access: { kind: "anyOf", permissions: ["staff.roles"] },
    handle: deleteRole,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
