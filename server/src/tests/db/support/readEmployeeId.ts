import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readEmployeeId = async ({ db, username }: { db: Kysely<TDatabase>; username: string }) => {
  const { id } = await db.selectFrom("employees").select("id").where("username", "=", username).executeTakeFirstOrThrow();

  return id;
};
