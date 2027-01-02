import { expressionBuilder, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { containerHoldings } from "./containerHoldings.ts";

export const stationHoldings = (asOf?: Expression<Date>) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("container_types as t")
    .leftJoin(containerHoldings(asOf).as("h"), (join) => join.onRef("h.containerType", "=", "t.code").on("h.locationKind", "=", "station"))
    .select(({ fn, lit }) => ["t.code as containerType", fn.coalesce("h.full", lit(0)).as("full"), fn.coalesce("h.empty", lit(0)).as("empty")]);
