import type { TLedgerKind, TLedgerRefType } from "@wrs/contract/receivable";
import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { creditFifo } from "../customer/creditFifo.ts";

export const receivableEntries = ({ customerId, asOf }: { customerId: string; asOf?: Expression<Date> }) => {
  const eb = expressionBuilder<TDatabase, never>();
  const isInTime = (createdAt: Expression<Date>) => (asOf ? sql<boolean>`${createdAt} <= ${asOf}` : sql<boolean>`true`);

  const deliveries = eb
    .selectFrom("deliveries as delivery")
    .select((inner) => [
      "delivery.id",
      sql<TLedgerRefType>`'delivery'::text`.as("refType"),
      sql<TLedgerKind>`'charge'::text`.as("kind"),
      "delivery.created_at as at",
      sql<string>`coalesce('Delivery: ' || ${inner
        .selectFrom("delivery_lines as line")
        .innerJoin("products as product", "product.id", "line.product_id")
        .select(sql<string>`string_agg(line.qty || ' x ' || product.name, ', ' order by product.name, product.id)`.as("names"))
        .whereRef("line.delivery_id", "=", "delivery.id")}, 'Delivery')`.as("description"),
      "delivery.amount as charge",
      sql<number>`0`.as("credit"),
      sql<number>`0`.as("kindRank"),
      sql<number | null>`null::bigint`.as("seq"),
    ])
    .where("delivery.customer_id", "=", customerId)
    .where("delivery.payment_type", "=", "credit")
    .where("delivery.voided_at", "is", null)
    .where(({ ref }) => isInTime(ref("delivery.created_at")));

  const sales = eb
    .selectFrom("walk_in_sales as sale")
    .select((inner) => [
      "sale.id",
      sql<TLedgerRefType>`'walk_in_sale'::text`.as("refType"),
      sql<TLedgerKind>`'charge'::text`.as("kind"),
      "sale.created_at as at",
      sql<string>`coalesce('Walk-in sale: ' || ${inner
        .selectFrom("walk_in_sale_lines as line")
        .innerJoin("products as product", "product.id", "line.product_id")
        .select(sql<string>`string_agg(line.qty || ' x ' || product.name, ', ' order by product.name, product.id)`.as("names"))
        .whereRef("line.sale_id", "=", "sale.id")}, 'Walk-in sale')`.as("description"),
      "sale.amount as charge",
      sql<number>`0`.as("credit"),
      sql<number>`0`.as("kindRank"),
      sql<number | null>`null::bigint`.as("seq"),
    ])
    .where("sale.customer_id", "=", customerId)
    .where("sale.payment_type", "=", "credit")
    .where("sale.voided_at", "is", null)
    .where(({ ref }) => isInTime(ref("sale.created_at")));

  const adjustments = eb
    .selectFrom("credit_adjustments as adjustment")
    .select(({ ref }) => [
      "adjustment.id",
      sql<TLedgerRefType>`'adjustment'::text`.as("refType"),
      sql<TLedgerKind>`'adjustment'::text`.as("kind"),
      "adjustment.created_at as at",
      sql<string>`'Adjustment: ' || ${ref("adjustment.reason")}`.as("description"),
      sql<number>`greatest(${ref("adjustment.amount")}, 0)`.as("charge"),
      sql<number>`greatest(-${ref("adjustment.amount")}, 0)`.as("credit"),
      sql<number>`1`.as("kindRank"),
      "adjustment.seq",
    ])
    .where("adjustment.customer_id", "=", customerId)
    .where(({ ref }) => isInTime(ref("adjustment.created_at")));

  const payments = eb
    .selectFrom("payments as payment")
    .select(({ ref }) => [
      "payment.id",
      sql<TLedgerRefType>`'payment'::text`.as("refType"),
      sql<TLedgerKind>`'payment'::text`.as("kind"),
      "payment.created_at as at",
      sql<string>`case ${ref("payment.method")} when 'cash' then 'Payment (cash)' else 'Payment (e-wallet)' end`.as("description"),
      sql<number>`0`.as("charge"),
      "payment.amount as credit",
      sql<number>`2`.as("kindRank"),
      sql<number | null>`null::bigint`.as("seq"),
    ])
    .where("payment.customer_id", "=", customerId)
    .where("payment.voided_at", "is", null)
    .where(({ ref }) => isInTime(ref("payment.created_at")));

  const ordered = eb
    .selectFrom(deliveries.unionAll(sales).unionAll(adjustments).unionAll(payments).as("line"))
    .selectAll("line")
    .select(({ ref }) =>
      sql<number>`row_number() over (order by ${ref("line.at")}, ${ref("line.kindRank")}, ${ref("line.seq")}, ${ref("line.id")})`.as("position")
    );

  return eb
    .selectFrom(ordered.as("o"))
    .leftJoin(creditFifo(asOf).as("f"), (join) => join.onRef("f.refId", "=", "o.id").on("f.customerId", "=", customerId))
    .select(({ ref }) => [
      "o.id",
      "o.refType",
      "o.kind",
      "o.at",
      isoText(ref("o.at")).as("occurredAt"),
      "o.description",
      "o.charge",
      "o.credit",
      sql<number | null>`case when ${ref("o.charge")} > 0 then ${ref("f.unpaid")} end`.as("openAmount"),
      sql<number>`sum(${ref("o.charge")} - ${ref("o.credit")}) over (order by ${ref("o.position")})`.as("balance"),
      "o.position",
    ]);
};
