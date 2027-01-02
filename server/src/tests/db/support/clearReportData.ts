import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { clearReportRows } from "./clearReportRows.ts";

export const clearReportData = async (db: Kysely<TDatabase>) => {
  await clearReportRows(db);
  await db.deleteFrom("credit_adjustments").execute();
  await db.deleteFrom("installments").execute();
  await db.deleteFrom("loans").execute();
  await db.deleteFrom("pay_line_adjustments").execute();
  await db.deleteFrom("pay_lines").execute();
  await db.deleteFrom("pay_runs").execute();
  await db.deleteFrom("container_counts").execute();
  await db.deleteFrom("water_readings").execute();
  await db.deleteFrom("meter_readings").execute();
  await db.deleteFrom("maintenance_logs").execute();
  await db.deleteFrom("stock_entries").execute();
  await db.deleteFrom("product_usages").execute();
  await db.deleteFrom("purchase_receipt_lines").execute();
  await db.deleteFrom("purchase_order_lines").execute();
  await db.deleteFrom("consumables").execute();
};
