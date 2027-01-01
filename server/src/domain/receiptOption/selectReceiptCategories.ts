import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectReceiptCategories = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("receipt_categories as c")
    .select((eb) => [
      "c.id",
      "c.parent_id as parentId",
      "c.name",
      eb
        .selectFrom("receipts as r")
        .select(eb.fn.countAll<number>().as("count"))
        .where((inner) =>
          inner.or([
            inner("r.category_id", "=", inner.ref("c.id")),
            inner("r.category_id", "in", inner.selectFrom("receipt_categories as s").select("s.id").whereRef("s.parent_id", "=", "c.id")),
          ])
        )
        .$asScalar()
        .$notNull()
        .as("receiptCount"),
    ])
    .orderBy((eb) => eb.fn("lower", ["c.name"]))
    .orderBy("c.id");
