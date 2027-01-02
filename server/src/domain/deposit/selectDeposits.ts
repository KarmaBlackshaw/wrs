import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";

export const selectDeposits = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("deposit_entries as d")
    .innerJoin("customers as c", "c.id", "d.customer_id")
    .innerJoin("employees as e", "e.id", "d.created_by")
    .select(({ ref }) => [
      "d.id",
      "d.customer_id as customerId",
      sql<string>`c.first_name || ' ' || c.last_name`.as("customerName"),
      "d.container_type as containerType",
      "d.qty",
      "d.amount",
      "d.kind",
      "d.method",
      "d.trip_id as tripId",
      "d.drawer_session_id as drawerSessionId",
      "d.ref_type as refType",
      "d.ref_id as refId",
      "d.created_by as createdBy",
      sql<string>`e.first_name || ' ' || e.last_name`.as("byName"),
      isoText(ref("d.created_at")).as("createdAt"),
      isoText(ref("d.updated_at")).as("updatedAt"),
    ]);
