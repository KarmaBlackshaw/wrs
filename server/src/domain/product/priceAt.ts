import { expressionBuilder, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const priceAt = (productId: Expression<string>, at: Date) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("prices as current")
    .select("current.amount")
    .where("current.product_id", "=", productId)
    .where("current.effective_from", "<=", at)
    .orderBy("current.effective_from", (order) => order.desc())
    .limit(1);
