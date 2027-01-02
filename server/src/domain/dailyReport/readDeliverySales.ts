import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { salesByMethod } from "./salesByMethod.ts";
import type { TReportDay } from "./toReportDay.ts";

export const readDeliverySales = (trx: Transaction<TDatabase>, { startsAt, endsAt }: TReportDay) =>
  trx
    .selectFrom("deliveries as d")
    .select(({ ref }) => salesByMethod({ amount: ref("d.amount"), method: ref("d.payment_type") }))
    .where("d.created_at", ">=", startsAt)
    .where("d.created_at", "<", endsAt)
    .where("d.voided_at", "is", null)
    .executeTakeFirstOrThrow();
