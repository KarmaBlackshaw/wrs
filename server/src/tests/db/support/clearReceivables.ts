import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const clearReceivables = async (db: Kysely<TDatabase>) => {
  await db.deleteFrom("delivery_lines").execute();
  await db.deleteFrom("deliveries").execute();
  await db.deleteFrom("walk_in_sale_lines").execute();
  await db.deleteFrom("walk_in_sales").execute();
  await db.deleteFrom("credit_adjustments").execute();
  await db.deleteFrom("payments").execute();
};
