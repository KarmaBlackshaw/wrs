import type { TDailySalesByChannel } from "@wrs/contract/dailyReport";
import type { TSaleSource } from "@wrs/contract/sale";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectSoldTotals } from "./selectSoldTotals.ts";
import type { TReportDay } from "./toReportDay.ts";

const CHANNELS: TSaleSource[] = ["walk_in", "delivery"];

export const readSalesByChannel = async (trx: Transaction<TDatabase>, day: TReportDay): Promise<TDailySalesByChannel[]> => {
  const sold = await selectSoldTotals(trx, day).select("f.channel").groupBy("f.channel").execute();

  return CHANNELS.map((channel) => sold.find((row) => row.channel === channel) ?? { channel, transactions: 0, units: 0, amount: 0 });
};
