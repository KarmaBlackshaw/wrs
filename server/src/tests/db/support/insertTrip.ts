import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertTripOptions = { db: Kysely<TDatabase>; riderId: string; loadedAt: string; status?: "open" | "returning" | "returned" | "reconciled" };

export const insertTrip = async ({ db, riderId, loadedAt, status = "reconciled" }: TInsertTripOptions) => {
  const id = randomUUID();

  await db.insertInto("trips").values({ id, rider_id: riderId, created_by: riderId, status, loaded_at: loadedAt, created_at: loadedAt }).execute();

  return id;
};
