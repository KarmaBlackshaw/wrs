import { randomUUID } from "node:crypto";
import type { TPermission } from "@wrs/contract/permission";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertRole } from "./insertRole.ts";
import { resetRolePermissions } from "./resetRolePermissions.ts";

type TKeepOnlyOptions = { db: Kysely<TDatabase>; employeeId: string; permissions: readonly TPermission[] };

export const keepOnlyPermissions = async ({ db, employeeId, permissions }: TKeepOnlyOptions) => {
  const roleId = randomUUID();
  await insertRole({ db, id: roleId, name: `Only ${roleId}` });
  await resetRolePermissions({ db, roleId, permissions });
  await db.updateTable("employees").set({ role_id: roleId }).where("id", "=", employeeId).execute();
  await db.deleteFrom("employee_permission_overrides").where("employee_id", "=", employeeId).execute();
};
