import type { TDailySalesByEmployee } from "@wrs/contract/dailyReport";
import type { TSaleSource } from "@wrs/contract/sale";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectSoldTotals } from "./selectSoldTotals.ts";
import type { TReportDay } from "./toReportDay.ts";

type TReadSalesByEmployeeOptions = { day: TReportDay; channel: TSaleSource };

export const readSalesByEmployee = (trx: Transaction<TDatabase>, { day, channel }: TReadSalesByEmployeeOptions): Promise<TDailySalesByEmployee[]> =>
  selectSoldTotals(trx, day)
    .innerJoin("employees as e", "e.id", "f.employeeId")
    .select(({ ref }) => ["e.id as employeeId", sql<string>`${ref("e.first_name")} || ' ' || ${ref("e.last_name")}`.as("name")])
    .where("f.channel", "=", channel)
    .groupBy("e.id")
    .orderBy("amount", "desc")
    .orderBy("name")
    .orderBy("e.id")
    .execute();
