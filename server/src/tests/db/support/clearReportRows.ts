import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { clearTrips } from "./clearTrips.ts";

export const clearReportRows = async (db: Kysely<TDatabase>) => {
  await clearTrips(db);
  await db.deleteFrom("void_refunds").execute();
  await db.deleteFrom("voids").execute();
  await db.deleteFrom("expenses").execute();
  await db.deleteFrom("walk_in_sale_lines").execute();
  await db.deleteFrom("walk_in_sales").execute();
  await db.deleteFrom("container_movements").execute();
  await db.deleteFrom("drawer_sessions").execute();
};
