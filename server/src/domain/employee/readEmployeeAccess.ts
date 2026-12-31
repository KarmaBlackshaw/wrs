import type { TEmployeeAccess } from "@wrs/contract/employee";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { employeeNotFound } from "../../lib/errors/employeeNotFound.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";
import { readPermissionRows } from "../access/readPermissionRows.ts";
import { toEffectivePermissions } from "../access/toEffectivePermissions.ts";

export const readEmployeeAccess = async (trx: Transaction<TDatabase>, employeeId: string | null): Promise<TEmployeeAccess> => {
  const employee = await trx
    .selectFrom("employees as e")
    .innerJoin("roles as r", "r.id", "e.role_id")
    .select(["e.id", "e.first_name as firstName", "e.last_name as lastName", "r.id as roleId", "r.name as roleName"])
    .where("e.id", "=", employeeId)
    .executeTakeFirst();

  if (!employee) {
    throw employeeNotFound();
  }

  const rowsByEmployee = await readPermissionRows(trx, { employeeId: employee.id });
  const rows = rowsByEmployee.get(employee.id) ?? [];

  return {
    employeeId: employee.id,
    employeeName: toFullName(employee),
    role: { id: employee.roleId, name: employee.roleName },
    rolePermissions: rows.filter(({ isFromRole }) => isFromRole).map(({ code }) => code),
    permissions: toEffectivePermissions(rows),
    grants: rows.filter(({ effect }) => effect === "grant").map(({ code }) => code),
    removals: rows.filter(({ effect }) => effect === "remove").map(({ code }) => code),
  };
};
