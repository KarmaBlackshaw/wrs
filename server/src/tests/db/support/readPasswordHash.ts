import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readPasswordHash = async ({ db, employeeId }: { db: Kysely<TDatabase>; employeeId: string }) => {
  const { password_hash } = await db.selectFrom("employee_credentials").select("password_hash").where("employee_id", "=", employeeId).executeTakeFirstOrThrow();

  return password_hash;
};
