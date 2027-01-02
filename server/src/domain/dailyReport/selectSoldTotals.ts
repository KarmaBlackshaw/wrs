import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { soldLines } from "./soldLines.ts";
import type { TReportDay } from "./toReportDay.ts";

export const selectSoldTotals = (trx: Transaction<TDatabase>, day: TReportDay) =>
  trx
    .selectFrom(soldLines(day).as("f"))
    .select(({ fn, lit }) => [
      fn.count<number>("f.saleId").distinct().as("transactions"),
      fn.coalesce(fn.sum<number>("f.qty"), lit(0)).as("units"),
      fn.coalesce(fn.sum<number>("f.amount"), lit(0)).as("amount"),
    ]);
