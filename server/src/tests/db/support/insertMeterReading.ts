import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertMeterReadingOptions = { db: Kysely<TDatabase>; liters: number; at: string; loggedBy: string };

export const insertMeterReading = async ({ db, liters, at, loggedBy }: TInsertMeterReadingOptions) => {
  await db.insertInto("meter_readings").values({ id: randomUUID(), liters, at, logged_by: loggedBy, created_at: at }).execute();
};
