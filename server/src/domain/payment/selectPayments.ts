import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";

export const selectPayments = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("payments as p")
    .innerJoin("customers as c", "c.id", "p.customer_id")
    .innerJoin("employees as e", "e.id", "p.collected_by")
    .select(({ ref }) => [
      "p.id",
      "p.customer_id as customerId",
      sql<string>`c.first_name || ' ' || c.last_name`.as("customerName"),
      "p.amount",
      "p.method",
      "p.source",
      "p.trip_id as tripId",
      "p.drawer_session_id as drawerSessionId",
      "p.collected_by as collectedBy",
      sql<string>`e.first_name || ' ' || e.last_name`.as("byName"),
      sql<string | null>`${isoText(sql<Date>`p.voided_at`)}`.as("voidedAt"),
      isoText(ref("p.created_at")).as("createdAt"),
      isoText(ref("p.updated_at")).as("updatedAt"),
    ]);
