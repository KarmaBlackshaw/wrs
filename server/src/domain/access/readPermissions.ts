import type { TMe } from "@wrs/contract/auth";
import { permissionSchema } from "@wrs/contract/permission";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { toEffectivePermissions } from "./toEffectivePermissions.ts";
import { toWorkspaces } from "./toWorkspaces.ts";

export const readPermissions = async (trx: Transaction<TDatabase>, employeeId: string): Promise<Pick<TMe, "permissions" | "workspaces">> => {
  const found = await trx
    .selectFrom("permissions as p")
    .leftJoin("employees as e", (join) => join.on("e.id", "=", employeeId))
    .leftJoin("role_permissions as rp", (join) => join.onRef("rp.role_id", "=", "e.role_id").onRef("rp.permission", "=", "p.code"))
    .leftJoin("employee_permission_overrides as o", (join) => join.onRef("o.employee_id", "=", "e.id").onRef("o.permission", "=", "p.code"))
    .select(["p.code", "p.implies", "p.workspace", "rp.permission as rolePermission", "o.effect"])
    .orderBy("p.sort_order")
    .execute();

  const rows = found.map(({ code, implies, workspace, rolePermission, effect }) => ({
    code: permissionSchema.parse(code),
    implies: permissionSchema.nullable().parse(implies),
    workspace,
    isFromRole: rolePermission != null,
    effect,
  }));

  const permissions = toEffectivePermissions(rows);
  const workspaces = toWorkspaces(rows.filter(({ code }) => permissions.includes(code)).map(({ workspace }) => workspace));

  return { permissions, workspaces };
};
