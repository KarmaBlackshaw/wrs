import type { TRoleUpdate } from "@wrs/contract/role";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { assertAdminRemains } from "../access/assertAdminRemains.ts";
import { lockAdminGuard } from "../access/lockAdminGuard.ts";
import { lockEditableRole } from "./lockEditableRole.ts";
import { readRole } from "./readRole.ts";
import { replaceRolePermissions } from "./replaceRolePermissions.ts";

export const updateRole = async ({ trx }: TCtx, { id, readBody }: { id: string | null; readBody: () => TRoleUpdate }) => {
  await lockAdminGuard(trx);

  const roleId = await lockEditableRole(trx, id);
  const { name, permissions } = readBody();

  await trx
    .updateTable("roles")
    .set((eb) => ({ name: name ?? eb.ref("name") }))
    .where("id", "=", roleId)
    .execute();

  if (permissions) {
    await replaceRolePermissions(trx, { roleId, codes: permissions });
  }

  await assertAdminRemains(trx);

  return readRole(trx, roleId);
};
