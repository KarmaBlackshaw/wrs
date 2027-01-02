import type { TDailyClosingContainer } from "@wrs/contract/dailyReport";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { stationHoldings } from "../container/stationHoldings.ts";
import { stationFlow } from "./stationFlow.ts";
import type { TReportDay } from "./toReportDay.ts";

export const readDayContainers = (trx: Transaction<TDatabase>, { startsAt, endsAt }: TReportDay): Promise<TDailyClosingContainer[]> => {
  const beforeDay = sql<Date>`(${startsAt} - interval '1 millisecond')`;
  const dayClose = sql<Date>`(${endsAt} - interval '1 millisecond')`;

  const dayFlow = stationFlow()
    .select("m.container_type as containerType")
    .where("m.created_at", ">=", startsAt)
    .where("m.created_at", "<", endsAt)
    .groupBy("m.container_type");

  return trx
    .selectFrom(stationHoldings(beforeDay).as("opening"))
    .innerJoin(stationHoldings(dayClose).as("closing"), "closing.containerType", "opening.containerType")
    .leftJoin(dayFlow.as("flow"), "flow.containerType", "opening.containerType")
    .select(({ fn, lit }) => [
      "opening.containerType",
      "opening.full as openingFull",
      "opening.empty as openingEmpty",
      fn.coalesce("flow.out", lit(0)).as("out"),
      fn.coalesce("flow.in", lit(0)).as("in"),
      "closing.full as closingFull",
      "closing.empty as closingEmpty",
    ])
    .orderBy("opening.containerType")
    .execute();
};
