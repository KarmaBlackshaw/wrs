import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

type TChargeType = "delivery" | "walk_in_sale" | "adjustment";

export const creditFifo = (asOf?: Expression<Date>) => {
  const eb = expressionBuilder<TDatabase, never>();
  const isInTime = (createdAt: Expression<Date>) => (asOf ? sql<boolean>`${createdAt} <= ${asOf}` : sql<boolean>`true`);

  const deliveries = eb
    .selectFrom("deliveries as delivery")
    .select([
      "delivery.customer_id as customerId",
      sql<TChargeType>`'delivery'::text`.as("refType"),
      "delivery.id as refId",
      "delivery.created_at as createdAt",
      "delivery.amount",
      sql<number>`0`.as("kindRank"),
      sql<number | null>`null::bigint`.as("seq"),
    ])
    .where("delivery.payment_type", "=", "credit")
    .where("delivery.voided_at", "is", null)
    .where(({ ref }) => isInTime(ref("delivery.created_at")));

  const sales = eb
    .selectFrom("walk_in_sales as sale")
    .select((inner) => [
      inner.ref("sale.customer_id").$notNull().as("customerId"),
      sql<TChargeType>`'walk_in_sale'::text`.as("refType"),
      "sale.id as refId",
      "sale.created_at as createdAt",
      "sale.amount",
      sql<number>`0`.as("kindRank"),
      sql<number | null>`null::bigint`.as("seq"),
    ])
    .where("sale.payment_type", "=", "credit")
    .where("sale.voided_at", "is", null)
    .where("sale.customer_id", "is not", null)
    .where(({ ref }) => isInTime(ref("sale.created_at")));

  const raises = eb
    .selectFrom("credit_adjustments as raise")
    .select([
      "raise.customer_id as customerId",
      sql<TChargeType>`'adjustment'::text`.as("refType"),
      "raise.id as refId",
      "raise.created_at as createdAt",
      "raise.amount",
      sql<number>`1`.as("kindRank"),
      "raise.seq",
    ])
    .where("raise.amount", ">", 0)
    .where(({ ref }) => isInTime(ref("raise.created_at")));

  const payments = eb
    .selectFrom("payments as payment")
    .select(["payment.customer_id as customerId", "payment.amount"])
    .where("payment.voided_at", "is", null)
    .where(({ ref }) => isInTime(ref("payment.created_at")));

  const reductions = eb
    .selectFrom("credit_adjustments as reduction")
    .select((inner) => ["reduction.customer_id as customerId", inner("reduction.amount", "*", -1).as("amount")])
    .where("reduction.amount", "<", 0)
    .where(({ ref }) => isInTime(ref("reduction.created_at")));

  const settled = eb
    .selectFrom(payments.unionAll(reductions).as("settlement"))
    .select((inner) => ["settlement.customerId", inner.fn.sum<number>("settlement.amount").as("paid")])
    .groupBy("settlement.customerId");

  return eb
    .selectFrom(deliveries.unionAll(sales).unionAll(raises).as("charge"))
    .leftJoin(settled.as("settled"), "settled.customerId", "charge.customerId")
    .select(({ ref }) => [
      "charge.customerId",
      "charge.refType",
      "charge.refId",
      "charge.createdAt",
      sql<number>`least(
        ${ref("charge.amount")},
        greatest(
          0,
          sum(${ref("charge.amount")}) over (
            partition by ${ref("charge.customerId")}
            order by ${ref("charge.createdAt")}, ${ref("charge.kindRank")}, ${ref("charge.seq")}, ${ref("charge.refId")}
          ) - coalesce(${ref("settled.paid")}, 0)
        )
      )`.as("unpaid"),
    ]);
};
