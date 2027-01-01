import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertEmployeeOptions = { db: Kysely<TDatabase>; id: string; roleId: string };

export const insertEmployee = async ({ db, id, roleId }: TInsertEmployeeOptions) => {
  await db
    .insertInto("employees")
    .values({
      id,
      username: id.slice(-12),
      first_name: "Asa",
      last_name: "King",
      phone: null,
      hire_date: "2026-01-05",
      role_id: roleId,
      created_at: "2026-01-05T00:00:00Z",
    })
    .execute();
};
