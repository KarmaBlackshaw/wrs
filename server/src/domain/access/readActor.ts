import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TActor } from "../../lib/context/makeCtx.ts";
import { readPermissions } from "./readPermissions.ts";

export const readActor = async (trx: Transaction<TDatabase>, employeeId: string): Promise<TActor | undefined> => {
  const employee = await trx
    .selectFrom("employees as e")
    .innerJoin("roles as r", "r.id", "e.role_id")
    .select([
      "e.id",
      "e.username",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "e.phone",
      "e.active as isActive",
      "r.id as roleId",
      "r.name as roleName",
    ])
    .where("e.id", "=", employeeId)
    .executeTakeFirst();

  if (!employee) {
    return undefined;
  }

  const { roleId, roleName, ...fields } = employee;
  const access = await readPermissions(trx, fields.id);

  return { ...fields, ...access, role: { id: roleId, name: roleName } };
};
