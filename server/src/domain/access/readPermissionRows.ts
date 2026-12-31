import { permissionSchema } from "@wrs/contract/permission";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const readPermissionRows = async (trx: Transaction<TDatabase>, scope: { employeeId: string } | "everyActive") => {
  const found = await trx
    .selectFrom("employees as e")
    .crossJoin("permissions as p")
    .leftJoin("role_permissions as rp", (join) => join.onRef("rp.role_id", "=", "e.role_id").onRef("rp.permission", "=", "p.code"))
    .leftJoin("employee_permission_overrides as o", (join) => join.onRef("o.employee_id", "=", "e.id").onRef("o.permission", "=", "p.code"))
    .select(["e.id as employeeId", "p.code", "p.implies", "p.workspace", "rp.permission as rolePermission", "o.effect"])
    .where((eb) => (scope === "everyActive" ? eb("e.active", "=", true) : eb("e.id", "=", scope.employeeId)))
    .orderBy("p.sort_order")
    .execute();

  const rows = found.map(({ employeeId: id, code, implies, workspace, rolePermission, effect }) => ({
    employeeId: id,
    code: permissionSchema.parse(code),
    implies: permissionSchema.nullable().parse(implies),
    workspace,
    isFromRole: rolePermission != null,
    effect,
  }));

  return Map.groupBy(rows, (row) => row.employeeId);
};
