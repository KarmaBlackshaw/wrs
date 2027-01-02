import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const clearTrips = async (db: Kysely<TDatabase>) => {
  await db.deleteFrom("delivery_lines").execute();
  await db.deleteFrom("deliveries").execute();
  await db.deleteFrom("deposit_entries").execute();
  await db.deleteFrom("payments").execute();
  await db.deleteFrom("trip_lines").execute();
  await db.deleteFrom("trips").execute();
  await db.deleteFrom("shortages").execute();
};
