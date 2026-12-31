import type { TPermission } from "@wrs/contract/permission";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { readPermissionClosure } from "../access/readPermissionClosure.ts";

export const replaceRolePermissions = async (trx: Transaction<TDatabase>, { roleId, codes }: { roleId: string; codes: readonly TPermission[] }) => {
  const closure = await readPermissionClosure(trx, codes);

  await trx.deleteFrom("role_permissions").where("role_id", "=", roleId).execute();

  if (closure.length > 0) {
    await trx
      .insertInto("role_permissions")
      .values(closure.map((permission) => ({ role_id: roleId, permission })))
      .execute();
  }
};
