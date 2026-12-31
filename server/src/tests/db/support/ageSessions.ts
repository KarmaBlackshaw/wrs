import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const ageSessions = async ({ db, interval }: { db: Kysely<TDatabase>; interval: string }) => {
  await db
    .updateTable("sessions")
    .set({ last_used_at: sql<Date>`now() - ${interval}::interval` })
    .execute();
};
