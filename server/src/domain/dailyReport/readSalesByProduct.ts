import type { TDailySalesByProduct } from "@wrs/contract/dailyReport";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { soldLines } from "./soldLines.ts";
import type { TReportDay } from "./toReportDay.ts";

export const readSalesByProduct = (trx: Transaction<TDatabase>, day: TReportDay): Promise<TDailySalesByProduct[]> => {
  const products = trx
    .selectFrom(soldLines(day).as("f"))
    .innerJoin("products as p", "p.id", "f.productId")
    .leftJoin("products as parent", "parent.id", "p.parent_id")
    .select(({ fn, lit }) => [
      "p.id as productId",
      "p.parent_id as parentId",
      "p.name",
      "p.variation_label as variationLabel",
      fn.coalesce("p.parent_id", "p.id").as("familyId"),
      fn.coalesce("parent.name", "p.name").as("familyName"),
      fn.coalesce(fn.sum<number>("f.qty").filterWhere("f.channel", "=", "walk_in"), lit(0)).as("walkInQty"),
      fn.coalesce(fn.sum<number>("f.qty").filterWhere("f.channel", "=", "delivery"), lit(0)).as("deliveryQty"),
      fn.sum<number>("f.qty").as("qty"),
      fn.coalesce(fn.sum<number>("f.amount").filterWhere("f.channel", "=", "walk_in"), lit(0)).as("walkInAmount"),
      fn.coalesce(fn.sum<number>("f.amount").filterWhere("f.channel", "=", "delivery"), lit(0)).as("deliveryAmount"),
      fn.sum<number>("f.amount").as("amount"),
    ])
    .groupBy(["p.id", "parent.id"]);

  return trx
    .selectFrom(products.as("g"))
    .select([
      "g.productId",
      "g.parentId",
      "g.name",
      "g.variationLabel",
      "g.walkInQty",
      "g.deliveryQty",
      "g.qty",
      "g.walkInAmount",
      "g.deliveryAmount",
      "g.amount",
    ])
    .orderBy(({ fn }) => fn.sum("g.amount").over((over) => over.partitionBy("g.familyId")), "desc")
    .orderBy("g.familyName")
    .orderBy("g.familyId")
    .orderBy("g.parentId", (order) => order.asc().nullsFirst())
    .orderBy("g.variationLabel")
    .orderBy("g.productId")
    .execute();
};
