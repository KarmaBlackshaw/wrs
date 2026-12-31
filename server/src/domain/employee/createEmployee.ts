import { randomUUID } from "node:crypto";
import type { TEmployeeCreate } from "@wrs/contract/employee";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { hashPassword } from "../auth/hashPassword.ts";
import { storePasswordHash } from "../auth/storePasswordHash.ts";
import { readEmployee } from "./readEmployee.ts";

export const createEmployee = async ({ trx, now }: TCtx, { body }: { body: TEmployeeCreate }) => {
  const role = await trx.selectFrom("roles").select("id").where("id", "=", body.roleId).executeTakeFirst();

  if (!role) {
    throw new DomainError({ statusCode: 422, code: "reference.not_found", message: "Role not found.", details: { field: "roleId" } });
  }

  const passwordHash = await hashPassword(body.password);
  const id = randomUUID();

  await trx
    .insertInto("employees")
    .values({
      id,
      created_at: now,
      active: true,
      role_id: role.id,
      username: body.username,
      first_name: body.firstName,
      last_name: body.lastName,
      phone: body.phone || null,
      hire_date: body.hireDate,
    })
    .execute();

  await storePasswordHash(trx, { employeeId: id, passwordHash });

  return readEmployee(trx, id);
};
