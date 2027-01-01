import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TReceiptRows } from "./filterReceipts.ts";

export const readReceiptTotals = (trx: Transaction<TDatabase>, matches: TReceiptRows) =>
  trx
    .selectFrom(matches.as("filtered"))
    .select((eb) => [
      eb.fn.coalesce(eb.fn.sum<number>("filtered.total"), eb.lit(0)).as("total"),
      eb.fn.coalesce(eb.fn.sum<number>("filtered.tax"), eb.lit(0)).as("tax"),
    ])
    .executeTakeFirstOrThrow();
