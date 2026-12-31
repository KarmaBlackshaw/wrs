import type { Kysely, Selectable } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const resetLogins = async ({ db, credentials }: { db: Kysely<TDatabase>; credentials: Selectable<TDatabase["employee_credentials"]>[] }) => {
  await db.deleteFrom("sessions").execute();
  await db.deleteFrom("employee_credentials").execute();
  await db.insertInto("employee_credentials").values(credentials).execute();
  await db.updateTable("employees").set({ active: true }).execute();
};
