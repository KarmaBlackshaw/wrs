import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectSales } from "../sale/selectSales.ts";
import type { TReportRange } from "./toDateRange.ts";

export const readSalesTotals = (trx: Transaction<TDatabase>, { startsAt, endsAt }: Pick<TReportRange, "startsAt" | "endsAt">) =>
  selectSales(trx)
    .select((eb) => [eb.fn.coalesce(eb.fn.sum<number>("s.amount"), eb.lit(0)).as("value"), eb.fn.countAll<number>().as("count")])
    .where("s.createdAt", ">=", startsAt)
    .where("s.createdAt", "<", endsAt)
    .where("s.voidedAt", "is", null)
    .executeTakeFirstOrThrow();
