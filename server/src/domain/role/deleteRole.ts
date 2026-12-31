import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { lockEditableRole } from "./lockEditableRole.ts";

export const deleteRole = async ({ trx }: TCtx, { id }: { id: string | null }) => {
  const roleId = await lockEditableRole(trx, id);

  const { employeeCount } = await trx
    .selectFrom("employees")
    .select((eb) => eb.fn.countAll<number>().as("employeeCount"))
    .where("role_id", "=", roleId)
    .executeTakeFirstOrThrow();

  if (employeeCount > 0) {
    throw new DomainError({
      statusCode: 409,
      code: "role.in_use",
      message: "Move the employees with this role to another role first.",
      details: { employeeCount },
    });
  }

  await trx.deleteFrom("roles").where("id", "=", roleId).execute();

  return null;
};
