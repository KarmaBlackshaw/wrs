import { expressionBuilder } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const latestMeterLiters = (asOf?: Date) => {
  const readings = expressionBuilder<TDatabase, never>().selectFrom("meter_readings as reading").select("reading.liters");
  const known = asOf ? readings.where("reading.at", "<=", asOf) : readings;

  return known.orderBy("reading.at", "desc").orderBy("reading.created_at", "desc").orderBy("reading.id", "desc").limit(1);
};
