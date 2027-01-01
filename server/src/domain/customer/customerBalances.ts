import { expressionBuilder, sql } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { creditFifo } from "./creditFifo.ts";

export const customerBalances = () => {
  const eb = expressionBuilder<TDatabase, never>();

  const delivered = eb
    .selectFrom("deliveries as delivery")
    .select(({ ref, fn }) => [
      "delivery.customer_id as customerId",
      sql<number>`sum(case when ${ref("delivery.payment_type")} = 'credit' then ${ref("delivery.amount")} else 0 end)`.as("credit"),
      fn.max("delivery.created_at").as("lastDeliveredAt"),
    ])
    .where("delivery.voided_at", "is", null)
    .groupBy("delivery.customer_id");

  const sold = eb
    .selectFrom("walk_in_sales as sale")
    .select((inner) => ["sale.customer_id as customerId", inner.fn.sum<number>("sale.amount").as("credit")])
    .where("sale.payment_type", "=", "credit")
    .where("sale.voided_at", "is", null)
    .where("sale.customer_id", "is not", null)
    .groupBy("sale.customer_id");

  const adjusted = eb
    .selectFrom("credit_adjustments as adjustment")
    .select((inner) => ["adjustment.customer_id as customerId", inner.fn.sum<number>("adjustment.amount").as("net")])
    .groupBy("adjustment.customer_id");

  const paid = eb
    .selectFrom("payments as payment")
    .select((inner) => ["payment.customer_id as customerId", inner.fn.sum<number>("payment.amount").as("paid")])
    .where("payment.voided_at", "is", null)
    .groupBy("payment.customer_id");

  const deposited = eb
    .selectFrom("deposit_entries as entry")
    .select(({ ref }) => [
      "entry.customer_id as customerId",
      sql<number>`sum(case ${ref("entry.kind")} when 'collected' then ${ref("entry.amount")} when 'waived' then 0 else -${ref("entry.amount")} end)`.as(
        "deposit"
      ),
    ])
    .groupBy("entry.customer_id");

  const moved = eb
    .selectFrom("container_movements as movement")
    .select(({ ref }) => [
      "movement.customer_id as customerId",
      "movement.container_type as containerType",
      sql<number>`sum(case
        when ${ref("movement.to_location")} = 'customer' then ${ref("movement.qty")}
        when ${ref("movement.from_location")} = 'customer' then -${ref("movement.qty")}
        else 0
      end)`.as("qty"),
    ])
    .where("movement.customer_id", "is not", null)
    .groupBy(["movement.customer_id", "movement.container_type"]);

  const held = eb
    .selectFrom(moved.as("moved"))
    .select(({ ref }) => [
      "moved.customerId",
      sql<Record<string, number>>`jsonb_object_agg(${ref("moved.containerType")}, ${ref("moved.qty")})`.as("heldByType"),
      sql<number>`sum(${ref("moved.qty")})::bigint`.as("total"),
    ])
    .groupBy("moved.customerId");

  const unpaid = eb
    .selectFrom(creditFifo().as("f"))
    .select(({ ref, fn }) => ["f.customerId", fn.min(manilaDate(ref("f.createdAt"))).as("oldestUnpaidOn")])
    .where("f.unpaid", ">", 0)
    .groupBy("f.customerId");

  return eb
    .selectFrom("customers as c")
    .leftJoin(delivered.as("d"), "d.customerId", "c.id")
    .leftJoin(sold.as("w"), "w.customerId", "c.id")
    .leftJoin(adjusted.as("a"), "a.customerId", "c.id")
    .leftJoin(paid.as("p"), "p.customerId", "c.id")
    .leftJoin(deposited.as("e"), "e.customerId", "c.id")
    .leftJoin(held.as("h"), "h.customerId", "c.id")
    .leftJoin(unpaid.as("u"), "u.customerId", "c.id")
    .select(({ ref }) => [
      "c.id as customerId",
      sql<number>`coalesce(${ref("d.credit")}, 0) + coalesce(${ref("w.credit")}, 0) + coalesce(${ref("a.net")}, 0) - coalesce(${ref("p.paid")}, 0)`.as(
        "creditBalance"
      ),
      sql<number>`coalesce(${ref("e.deposit")}, 0)`.as("depositOnFile"),
      sql<Record<string, number>>`coalesce(${ref("h.heldByType")}, '{}'::jsonb)`.as("heldByType"),
      sql<number>`coalesce(${ref("h.total")}, 0)`.as("containersHeld"),
      "d.lastDeliveredAt",
      sql<string | null>`${manilaDate(ref("d.lastDeliveredAt").$notNull())} + ${ref("c.delivery_interval_days")}`.as("nextDueOn"),
      "u.oldestUnpaidOn",
    ]);
};
