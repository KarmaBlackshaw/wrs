import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const tripCash = (tripId: Expression<string>) => {
  const eb = expressionBuilder<TDatabase, never>();

  const deliveries = eb
    .selectFrom("deliveries as cash_delivery")
    .select((q) => q.fn.coalesce(q.fn.sum<number>("cash_delivery.amount"), q.lit(0)).as("sum"))
    .where("cash_delivery.trip_id", "=", tripId)
    .where("cash_delivery.payment_type", "=", "cash")
    .where("cash_delivery.voided_at", "is", null);

  const collected = eb
    .selectFrom("deposit_entries as collected")
    .select((q) => q.fn.coalesce(q.fn.sum<number>("collected.amount"), q.lit(0)).as("sum"))
    .where("collected.trip_id", "=", tripId)
    .where("collected.kind", "=", "collected")
    .where("collected.method", "=", "cash");

  const refunded = eb
    .selectFrom("deposit_entries as refunded")
    .select((q) => q.fn.coalesce(q.fn.sum<number>("refunded.amount"), q.lit(0)).as("sum"))
    .where("refunded.trip_id", "=", tripId)
    .where("refunded.kind", "=", "refunded")
    .where("refunded.method", "=", "cash")
    .where("refunded.drawer_session_id", "is", null);

  const payments = eb
    .selectFrom("payments as cash_payment")
    .select((q) => q.fn.coalesce(q.fn.sum<number>("cash_payment.amount"), q.lit(0)).as("sum"))
    .where("cash_payment.trip_id", "=", tripId)
    .where("cash_payment.method", "=", "cash")
    .where("cash_payment.voided_at", "is", null);

  return eb
    .selectFrom("trips as cash_trip")
    .select(sql<number>`${deliveries} + ${collected} - ${refunded} + ${payments}`.as("expected"))
    .where("cash_trip.id", "=", tripId);
};
