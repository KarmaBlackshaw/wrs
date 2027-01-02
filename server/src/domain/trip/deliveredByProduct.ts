import { expressionBuilder, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const deliveredByProduct = (tripId: Expression<string>) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("delivery_lines as delivered_line")
    .innerJoin("deliveries as delivered_delivery", "delivered_delivery.id", "delivered_line.delivery_id")
    .select(({ fn }) => [
      "delivered_line.product_id as productId",
      fn.sum<number>("delivered_line.qty").as("delivered"),
      fn.sum<number>("delivered_line.empties_collected").as("emptiesCollected"),
    ])
    .where("delivered_delivery.trip_id", "=", tripId)
    .where("delivered_delivery.voided_at", "is", null)
    .groupBy("delivered_line.product_id");
