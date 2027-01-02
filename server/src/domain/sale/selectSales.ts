import type { TSaleSource } from "@wrs/contract/sale";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectSales = (trx: Transaction<TDatabase>) => {
  const walkIns = trx
    .selectFrom("walk_in_sales as w")
    .innerJoin("drawer_sessions as ds", "ds.id", "w.drawer_session_id")
    .innerJoin("employees as e", "e.id", "ds.cashier_id")
    .leftJoin("customers as c", "c.id", "w.customer_id")
    .select([
      "w.id",
      sql<TSaleSource>`'walk_in'::text`.as("source"),
      sql<string>`'walk_in_sale'::text`.as("voidRefType"),
      "w.created_at as createdAt",
      sql<string | null>`c.first_name || ' ' || c.last_name`.as("customerName"),
      sql<string>`e.first_name || ' ' || e.last_name`.as("byName"),
      "w.amount",
      "w.payment_type as paymentType",
      "w.voided_at as voidedAt",
    ]);

  const deliveries = trx
    .selectFrom("deliveries as d")
    .innerJoin("trips as t", "t.id", "d.trip_id")
    .innerJoin("employees as e", "e.id", "t.rider_id")
    .innerJoin("customers as c", "c.id", "d.customer_id")
    .select([
      "d.id",
      sql<TSaleSource>`'delivery'::text`.as("source"),
      sql<string>`'delivery'::text`.as("voidRefType"),
      "d.created_at as createdAt",
      sql<string | null>`c.first_name || ' ' || c.last_name`.as("customerName"),
      sql<string>`e.first_name || ' ' || e.last_name`.as("byName"),
      "d.amount",
      "d.payment_type as paymentType",
      "d.voided_at as voidedAt",
    ]);

  return trx.selectFrom(walkIns.unionAll(deliveries).as("s"));
};
