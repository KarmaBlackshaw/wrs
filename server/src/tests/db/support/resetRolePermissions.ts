import type { TPermission } from "@wrs/contract/permission";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TResetOptions = { db: Kysely<TDatabase>; roleId: string; permissions: readonly TPermission[] };

export const resetRolePermissions = async ({ db, roleId, permissions }: TResetOptions) => {
  await db.deleteFrom("role_permissions").where("role_id", "=", roleId).execute();

  await db
    .insertInto("role_permissions")
    .values(permissions.map((permission) => ({ role_id: roleId, permission })))
    .execute();
};
