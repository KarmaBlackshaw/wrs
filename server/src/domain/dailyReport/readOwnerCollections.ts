import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { sumsByMethod } from "./sumsByMethod.ts";
import type { TReportDay } from "./toReportDay.ts";

export const readOwnerCollections = (trx: Transaction<TDatabase>, { startsAt, endsAt }: TReportDay) =>
  trx
    .selectFrom("payments as p")
    .select(({ ref }) => sumsByMethod({ amount: ref("p.amount"), method: ref("p.method") }))
    .where("p.source", "=", "owner")
    .where("p.created_at", ">=", startsAt)
    .where("p.created_at", "<", endsAt)
    .where("p.voided_at", "is", null)
    .executeTakeFirstOrThrow();
