import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectEmployees = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("employees as e")
    .innerJoin("roles as r", "r.id", "e.role_id")
    .select([
      "e.id",
      "e.username",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "e.phone",
      "e.hire_date as hireDate",
      "e.active",
      "r.id as roleId",
      "r.name as roleName",
      "e.created_at as createdAt",
      "e.updated_at as updatedAt",
    ]);
