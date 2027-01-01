import { expressionBuilder, sql, type Expression } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";
import { lineTotal } from "./lineTotal.ts";
import { receivedQty } from "./receivedQty.ts";

export const purchaseOrderLines = (purchaseOrderId: Expression<string>) =>
  jsonArrayFrom(
    expressionBuilder<TDatabase, never>()
      .selectFrom("purchase_order_lines as l")
      .leftJoin("products as p", "p.id", "l.product_id")
      .leftJoin("consumables as c", "c.id", "l.consumable_id")
      .innerJoinLateral(
        (eb) => receivedQty(eb.ref("l.id")).as("received"),
        (join) => join.onTrue()
      )
      .select((eb) => [
        "l.id",
        "l.position",
        "l.product_id as productId",
        "l.consumable_id as consumableId",
        eb.fn.coalesce("p.name", "c.name").$notNull().as("itemName"),
        eb.fn.coalesce("c.unit", eb.val("pc")).as("unit"),
        sql<boolean>`c.id is not null or p.container_type is not null`.as("isStocked"),
        "l.qty",
        "l.unit_cost as unitCost",
        lineTotal(eb.ref("l.qty"), eb.ref("l.unit_cost")).as("lineTotal"),
        "received.qty as receivedQty",
        sql<number>`${eb.ref("l.qty")} - ${eb.ref("received.qty")}`.as("remainingQty"),
      ])
      .where("l.purchase_order_id", "=", purchaseOrderId)
      .orderBy("l.position")
  );
