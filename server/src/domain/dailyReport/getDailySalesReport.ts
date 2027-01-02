import type { TDailyReportQuery } from "@wrs/contract/dailyReport";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readSalesByChannel } from "./readSalesByChannel.ts";
import { readSalesByEmployee } from "./readSalesByEmployee.ts";
import { readSalesByPayment } from "./readSalesByPayment.ts";
import { readSalesByProduct } from "./readSalesByProduct.ts";
import { selectSoldTotals } from "./selectSoldTotals.ts";
import { toReportDay } from "./toReportDay.ts";

export const getDailySalesReport = async ({ trx, now }: TCtx, { query }: { query: TDailyReportQuery }) => {
  const day = toReportDay({ date: query.date, now });

  const totals = await selectSoldTotals(trx, day).executeTakeFirstOrThrow();
  const byChannel = await readSalesByChannel(trx, day);
  const byPayment = await readSalesByPayment(trx, day);
  const byProduct = await readSalesByProduct(trx, day);
  const byCashier = await readSalesByEmployee(trx, { day, channel: "walk_in" });
  const byRider = await readSalesByEmployee(trx, { day, channel: "delivery" });

  return { date: day.date, totals, byChannel, byPayment, byProduct, byCashier, byRider };
};
