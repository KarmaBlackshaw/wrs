import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertEmployeeOptions = { db: Kysely<TDatabase>; id: string; roleId: string; firstName?: string; lastName?: string };

export const insertEmployee = async ({ db, id, roleId, firstName = "Asa", lastName = "King" }: TInsertEmployeeOptions) => {
  await db
    .insertInto("employees")
    .values({
      id,
      username: id.slice(-12),
      first_name: firstName,
      last_name: lastName,
      phone: null,
      hire_date: "2026-01-05",
      role_id: roleId,
      created_at: "2026-01-05T00:00:00Z",
    })
    .execute();
};
