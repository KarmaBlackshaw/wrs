import { expressionBuilder } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const stationFlow = () =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("container_movements as m")
    .select(({ fn, lit, and, eb }) => [
      fn.coalesce(fn.sum<number>("m.qty").filterWhere(and([eb("m.from_location", "=", "station"), eb("m.to_location", "<>", "station")])), lit(0)).as("out"),
      fn.coalesce(fn.sum<number>("m.qty").filterWhere(and([eb("m.to_location", "=", "station"), eb("m.from_location", "<>", "station")])), lit(0)).as("in"),
    ]);
