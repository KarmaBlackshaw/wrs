import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TReportDay } from "./toReportDay.ts";

export const readOwnerExpenses = async (trx: Transaction<TDatabase>, { date }: TReportDay) => {
  const { total } = await trx
    .selectFrom("expenses as x")
    .select(({ fn, lit }) => fn.coalesce(fn.sum<number>("x.amount"), lit(0)).as("total"))
    .where("x.date", "=", date)
    .where("x.source", "=", "owner")
    .where("x.deleted_at", "is", null)
    .executeTakeFirstOrThrow();

  return total;
};
