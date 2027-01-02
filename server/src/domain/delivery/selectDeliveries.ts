import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { deliveryLines } from "./deliveryLines.ts";

export const selectDeliveries = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("deliveries as d")
    .innerJoin("customers as c", "c.id", "d.customer_id")
    .innerJoin("trips as t", "t.id", "d.trip_id")
    .innerJoin("employees as r", "r.id", "t.rider_id")
    .select((eb) => [
      "d.id",
      "d.trip_id as tripId",
      "d.customer_id as customerId",
      sql<string>`${eb.ref("c.first_name")} || ' ' || ${eb.ref("c.last_name")}`.as("customerName"),
      sql<string>`${eb.ref("r.first_name")} || ' ' || ${eb.ref("r.last_name")}`.as("riderName"),
      deliveryLines(eb.ref("d.id")).as("lines"),
      "d.amount",
      "d.payment_type as paymentType",
      eb
        .selectFrom("deposit_entries as own_deposit")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("own_deposit.amount"), q.lit(0)).as("sum"))
        .whereRef("own_deposit.ref_id", "=", "d.id")
        .where("own_deposit.kind", "=", "collected")
        .where("own_deposit.ref_type", "=", "delivery")
        .$asScalar()
        .$notNull()
        .as("depositCollected"),
      "d.voided_at as voidedAt",
      "d.created_at as createdAt",
      "d.updated_at as updatedAt",
    ]);
