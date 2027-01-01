import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectReceiptTags = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("receipt_tags as t")
    .select((eb) => [
      "t.id",
      "t.name",
      eb
        .selectFrom("receipt_tag_links as l")
        .select(eb.fn.countAll<number>().as("count"))
        .whereRef("l.tag_id", "=", "t.id")
        .$asScalar()
        .$notNull()
        .as("receiptCount"),
    ])
    .orderBy((eb) => eb.fn("lower", ["t.name"]))
    .orderBy("t.id");
