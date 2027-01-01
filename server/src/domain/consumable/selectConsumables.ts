import type { Transaction } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";
import { stockOnHand } from "../stock/stockOnHand.ts";
import { stockStatus } from "../stock/stockStatus.ts";

export const selectConsumables = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("consumables as c")
    .innerJoinLateral(
      (eb) => stockOnHand(eb.ref("c.id")).as("stock"),
      (join) => join.onTrue()
    )
    .select((eb) => [
      "c.id",
      "c.name",
      "c.unit",
      "c.kind",
      "c.reorder_level as reorderLevel",
      "c.interval_liters as intervalLiters",
      "c.interval_days as intervalDays",
      "stock.onHand",
      stockStatus(eb.ref("stock.onHand"), eb.ref("c.reorder_level")).as("stockStatus"),
      jsonArrayFrom(
        eb
          .selectFrom("product_usages as u")
          .innerJoin("products as p", "p.id", "u.product_id")
          .select(["u.product_id as productId", "p.name as productName", "u.qty_per_unit as qty"])
          .whereRef("u.consumable_id", "=", "c.id")
          .orderBy("p.created_at")
          .orderBy("p.id")
      ).as("usages"),
      "c.created_at as createdAt",
      "c.updated_at as updatedAt",
    ]);
