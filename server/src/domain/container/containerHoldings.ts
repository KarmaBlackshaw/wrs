import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const containerHoldings = (asOf?: Expression<Date>) => {
  const eb = expressionBuilder<TDatabase, never>();
  const isInTime = (createdAt: Expression<Date>) => (asOf ? sql<boolean>`${createdAt} <= ${asOf}` : sql<boolean>`true`);

  const arrivals = eb
    .selectFrom("container_movements as arrival")
    .select((side) => [
      "arrival.to_location as locationKind",
      side
        .case("arrival.to_location")
        .when("rider")
        .then(side.ref("arrival.rider_id"))
        .when("customer")
        .then(side.ref("arrival.customer_id"))
        .end()
        .as("locationId"),
      "arrival.container_type as containerType",
      "arrival.full as isFull",
      "arrival.qty as qty",
    ])
    .where(({ ref }) => isInTime(ref("arrival.created_at")));

  const departures = eb
    .selectFrom("container_movements as departure")
    .select((side) => [
      "departure.from_location as locationKind",
      side
        .case("departure.from_location")
        .when("rider")
        .then(side.ref("departure.rider_id"))
        .when("customer")
        .then(side.ref("departure.customer_id"))
        .end()
        .as("locationId"),
      "departure.container_type as containerType",
      side.case().when("departure.type", "=", "filled").then(false).else(side.ref("departure.full")).end().as("isFull"),
      side("departure.qty", "*", -1).as("qty"),
    ])
    .where(({ ref }) => isInTime(ref("departure.created_at")));

  return eb
    .selectFrom(arrivals.unionAll(departures).as("side"))
    .select(({ ref }) => [
      "side.locationKind",
      "side.locationId",
      "side.containerType",
      sql<number>`sum(case when ${ref("side.isFull")} then ${ref("side.qty")} else 0 end)::integer`.as("full"),
      sql<number>`sum(case when ${ref("side.isFull")} then 0 else ${ref("side.qty")} end)::integer`.as("empty"),
    ])
    .groupBy(["side.locationKind", "side.locationId", "side.containerType"]);
};
