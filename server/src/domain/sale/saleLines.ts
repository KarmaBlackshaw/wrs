import { expressionBuilder, type Expression } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";

export const saleLines = (saleId: Expression<string>) => {
  const eb = expressionBuilder<TDatabase, never>();

  const walkInLines = eb.selectFrom("walk_in_sale_lines as wl").select(["wl.sale_id as saleId", "wl.product_id as productId", "wl.qty"]);
  const deliveryLines = eb.selectFrom("delivery_lines as dl").select(["dl.delivery_id as saleId", "dl.product_id as productId", "dl.qty"]);

  return jsonArrayFrom(
    eb
      .selectFrom(walkInLines.unionAll(deliveryLines).as("l"))
      .innerJoin("products as p", "p.id", "l.productId")
      .select(["l.productId", "p.name as productName", "l.qty"])
      .where("l.saleId", "=", saleId)
      .orderBy("p.name", (order) => order.collate("und-x-icu"))
      .orderBy("l.productId")
  );
};
