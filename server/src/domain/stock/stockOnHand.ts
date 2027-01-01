import { expressionBuilder, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const stockOnHand = (consumableId: Expression<string>) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("stock_entries as entry")
    .select((eb) => eb.fn.coalesce(eb.fn.sum<number>("entry.qty"), eb.lit(0)).as("onHand"))
    .where("entry.consumable_id", "=", consumableId);
