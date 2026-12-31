import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const writePasswordHash = async ({ db, employeeId, passwordHash }: { db: Kysely<TDatabase>; employeeId: string; passwordHash: string }) => {
  await db.updateTable("employee_credentials").set({ password_hash: passwordHash }).where("employee_id", "=", employeeId).execute();
};
