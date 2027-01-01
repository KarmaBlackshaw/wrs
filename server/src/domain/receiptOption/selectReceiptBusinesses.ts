import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectReceiptBusinesses = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("receipt_businesses as b")
    .select((eb) => [
      "b.id",
      "b.name",
      eb
        .selectFrom("receipts as r")
        .select(eb.fn.countAll<number>().as("count"))
        .whereRef("r.business_id", "=", "b.id")
        .$asScalar()
        .$notNull()
        .as("receiptCount"),
    ])
    .orderBy((eb) => eb.fn("lower", ["b.name"]))
    .orderBy("b.id");
