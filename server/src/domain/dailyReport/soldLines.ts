import type { TSaleSource } from "@wrs/contract/sale";
import { expressionBuilder, sql } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TReportDay } from "./toReportDay.ts";

export const soldLines = ({ startsAt, endsAt }: Pick<TReportDay, "startsAt" | "endsAt">) => {
  const eb = expressionBuilder<TDatabase, never>();

  const walkIns = eb
    .selectFrom("walk_in_sales as w")
    .innerJoin("walk_in_sale_lines as wl", "wl.sale_id", "w.id")
    .innerJoin("drawer_sessions as ds", "ds.id", "w.drawer_session_id")
    .select(({ ref }) => [
      sql<TSaleSource>`'walk_in'::text`.as("channel"),
      "w.id as saleId",
      "wl.product_id as productId",
      "wl.qty",
      sql<number>`${ref("wl.qty")}::bigint * ${ref("wl.unit_price")}`.as("amount"),
      "w.payment_type as paymentType",
      "ds.cashier_id as employeeId",
    ])
    .where("w.created_at", ">=", startsAt)
    .where("w.created_at", "<", endsAt)
    .where("w.voided_at", "is", null);

  const deliveries = eb
    .selectFrom("deliveries as d")
    .innerJoin("delivery_lines as dl", "dl.delivery_id", "d.id")
    .innerJoin("trips as t", "t.id", "d.trip_id")
    .select(({ ref }) => [
      sql<TSaleSource>`'delivery'::text`.as("channel"),
      "d.id as saleId",
      "dl.product_id as productId",
      "dl.qty",
      sql<number>`${ref("dl.qty")}::bigint * ${ref("dl.unit_price")}`.as("amount"),
      "d.payment_type as paymentType",
      "t.rider_id as employeeId",
    ])
    .where("d.created_at", ">=", startsAt)
    .where("d.created_at", "<", endsAt)
    .where("d.voided_at", "is", null);

  return walkIns.unionAll(deliveries);
};
