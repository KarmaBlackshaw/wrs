import type { TEmployeeAccessBody } from "@wrs/contract/employee";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { employeeNotFound } from "../../lib/errors/employeeNotFound.ts";
import { assertAdminRemains } from "../access/assertAdminRemains.ts";
import { lockAdminGuard } from "../access/lockAdminGuard.ts";
import { readPermissionClosure } from "../access/readPermissionClosure.ts";
import { readRole } from "../role/readRole.ts";
import { readEmployeeAccess } from "./readEmployeeAccess.ts";

export const setEmployeeAccess = async ({ trx }: TCtx, { id, readBody }: { id: string | null; readBody: () => TEmployeeAccessBody }) => {
  await lockAdminGuard(trx);

  const employee = await trx.selectFrom("employees").select("id").where("id", "=", id).forUpdate().executeTakeFirst();

  if (!employee) {
    throw employeeNotFound();
  }

  const { roleId, permissions } = readBody();
  const role = await trx.selectFrom("roles").select("id").where("id", "=", roleId).forShare().executeTakeFirst();

  if (!role) {
    throw new DomainError({
      statusCode: 422,
      code: "reference.not_found",
      message: "The selected role was not found.",
      details: { field: "roleId" },
    });
  }

  const { permissions: roleCodes } = await readRole(trx, role.id);
  const desired = await readPermissionClosure(trx, permissions);

  await trx.updateTable("employees").set({ role_id: role.id }).where("id", "=", employee.id).where("role_id", "!=", role.id).execute();
  await trx.deleteFrom("employee_permission_overrides").where("employee_id", "=", employee.id).execute();

  const overrides = [
    ...desired.filter((code) => !roleCodes.includes(code)).map((permission) => ({ permission, effect: "grant" as const })),
    ...roleCodes.filter((code) => !desired.includes(code)).map((permission) => ({ permission, effect: "remove" as const })),
  ];

  if (overrides.length > 0) {
    await trx
      .insertInto("employee_permission_overrides")
      .values(overrides.map((override) => ({ ...override, employee_id: employee.id })))
      .execute();
  }

  await assertAdminRemains(trx);

  return readEmployeeAccess(trx, employee.id);
};
