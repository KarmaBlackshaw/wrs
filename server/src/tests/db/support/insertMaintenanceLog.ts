import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertMaintenanceLogOptions = { db: Kysely<TDatabase>; consumableId: string; at: string; meterLiters: number; loggedBy: string };

export const insertMaintenanceLog = async ({ db, consumableId, at, meterLiters, loggedBy }: TInsertMaintenanceLogOptions) => {
  await db
    .insertInto("maintenance_logs")
    .values({ id: randomUUID(), consumable_id: consumableId, at, meter_liters: meterLiters, logged_by: loggedBy, created_at: at })
    .execute();
};
