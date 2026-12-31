import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const setActive = async ({ db, employeeId, isActive }: { db: Kysely<TDatabase>; employeeId: string; isActive: boolean }) => {
  await db.updateTable("employees").set({ active: isActive }).where("id", "=", employeeId).execute();
};
