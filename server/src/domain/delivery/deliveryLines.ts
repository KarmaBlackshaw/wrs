import { expressionBuilder, type Expression } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";

export const deliveryLines = (deliveryId: Expression<string>) =>
  jsonArrayFrom(
    expressionBuilder<TDatabase, never>()
      .selectFrom("delivery_lines as sold_line")
      .innerJoin("products as sold_product", "sold_product.id", "sold_line.product_id")
      .select([
        "sold_line.product_id as productId",
        "sold_product.name as productName",
        "sold_line.qty",
        "sold_line.unit_price as unitPrice",
        "sold_line.empties_collected as emptiesCollected",
      ])
      .where("sold_line.delivery_id", "=", deliveryId)
      .orderBy("sold_product.name", (order) => order.collate("und-x-icu"))
      .orderBy("sold_line.product_id")
  );
