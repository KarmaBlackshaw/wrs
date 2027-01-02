import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertWaterReadingOptions = { db: Kysely<TDatabase>; id: string; at: string; tds: number; ph?: number; loggedBy: string; createdAt?: string };

export const insertWaterReading = async ({ db, id, at, tds, ph, loggedBy, createdAt = at }: TInsertWaterReadingOptions) => {
  await db.insertInto("water_readings").values({ id, at, tds, ph, logged_by: loggedBy, created_at: createdAt }).execute();
};
