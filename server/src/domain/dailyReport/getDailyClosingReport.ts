import type { TDailyReportQuery } from "@wrs/contract/dailyReport";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readClosingSessions } from "./readClosingSessions.ts";
import { readDayContainers } from "./readDayContainers.ts";
import { readDeliverySales } from "./readDeliverySales.ts";
import { readOwnerCollections } from "./readOwnerCollections.ts";
import { readOwnerExpenses } from "./readOwnerExpenses.ts";
import { toReportDay } from "./toReportDay.ts";
import { toStationTotals } from "./toStationTotals.ts";

export const getDailyClosingReport = async ({ trx, now }: TCtx, { query }: { query: TDailyReportQuery }) => {
  const day = toReportDay({ date: query.date, now });

  const sessions = await readClosingSessions(trx, day);
  const deliverySales = await readDeliverySales(trx, day);
  const ownerCollections = await readOwnerCollections(trx, day);
  const ownerExpenses = await readOwnerExpenses(trx, day);
  const containers = await readDayContainers(trx, day);

  return {
    date: day.date,
    sessions,
    station: { ...toStationTotals(sessions), deliverySales, ownerCollections, ownerExpenses },
    containers,
  };
};
