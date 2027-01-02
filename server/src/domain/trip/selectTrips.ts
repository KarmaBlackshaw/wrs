import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { tripCash } from "./tripCash.ts";

export const selectTrips = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("trips as t")
    .innerJoin("employees as r", "r.id", "t.rider_id")
    .innerJoin("employees as cb", "cb.id", "t.created_by")
    .leftJoin("employees as rb", "rb.id", "t.received_by")
    .leftJoin("employees as rc", "rc.id", "t.reconciled_by")
    .innerJoinLateral(
      (eb) => tripCash(eb.ref("t.id")).as("x"),
      (join) => join.onTrue()
    )
    .select(({ ref }) => [
      "t.id",
      "t.rider_id as riderId",
      sql<string>`${ref("r.first_name")} || ' ' || ${ref("r.last_name")}`.as("riderName"),
      "t.created_by as createdBy",
      sql<string>`${ref("cb.first_name")} || ' ' || ${ref("cb.last_name")}`.as("createdByName"),
      "t.status",
      "t.loaded_at as loadedAt",
      "t.ended_at as endedAt",
      "t.returned_at as returnedAt",
      "t.received_by as receivedBy",
      sql<string | null>`${ref("rb.first_name")} || ' ' || ${ref("rb.last_name")}`.as("receivedByName"),
      "t.received_drawer_session_id as receivedDrawerSessionId",
      "t.reconciled_by as reconciledBy",
      sql<string | null>`${ref("rc.first_name")} || ' ' || ${ref("rc.last_name")}`.as("reconciledByName"),
      "t.reconciled_at as reconciledAt",
      "x.expected as expectedCash",
      "t.cash_remitted as cashRemitted",
      sql<number | null>`${ref("t.cash_remitted")} - ${ref("x.expected")}`.as("cashVariance"),
      "t.created_at as createdAt",
      "t.updated_at as updatedAt",
    ]);
