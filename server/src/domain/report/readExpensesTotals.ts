import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TReportRange } from "./toDateRange.ts";

export const readExpensesTotals = (trx: Transaction<TDatabase>, { from, to }: Pick<TReportRange, "from" | "to">) =>
  trx
    .selectFrom("expenses as x")
    .select((eb) => [eb.fn.coalesce(eb.fn.sum<number>("x.amount"), eb.lit(0)).as("value"), eb.fn.countAll<number>().as("count")])
    .where("x.deleted_at", "is", null)
    .where("x.date", ">=", from)
    .where("x.date", "<=", to)
    .executeTakeFirstOrThrow();
