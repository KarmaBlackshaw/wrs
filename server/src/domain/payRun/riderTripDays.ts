import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import type { TPayPeriod } from "./TPayPeriod.ts";

export const riderTripDays = ({ employeeId, periodStart, periodEnd }: TPayPeriod & { employeeId: Expression<string> }) => {
  const days = expressionBuilder<TDatabase, never>()
    .selectFrom("trips as day_trip")
    .leftJoin("deliveries as day_delivery", (join) => join.onRef("day_delivery.trip_id", "=", "day_trip.id").on("day_delivery.voided_at", "is", null))
    .leftJoin("delivery_lines as day_line", "day_line.delivery_id", "day_delivery.id")
    .leftJoin("products as day_product", (join) => join.onRef("day_product.id", "=", "day_line.product_id").on("day_product.container_type", "is not", null))
    .select(({ ref }) => sql<number>`coalesce(sum(${ref("day_line.qty")}) filter (where ${ref("day_product.id")} is not null), 0)::bigint`.as("delivered"))
    .where("day_trip.rider_id", "=", employeeId)
    .where("day_trip.status", "=", "reconciled")
    .where("day_trip.loaded_at", ">=", manilaDayStart(periodStart))
    .where("day_trip.loaded_at", "<", manilaDayStart(sql<string>`(${periodEnd}::date + 1)`))
    .groupBy(({ ref }) => manilaDate(ref("day_trip.loaded_at")))
    .orderBy(({ ref }) => manilaDate(ref("day_trip.loaded_at")));

  return sql<number[]>`array(${days})`;
};
