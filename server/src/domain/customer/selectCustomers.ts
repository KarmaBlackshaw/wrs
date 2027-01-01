import type { TAgingBucket } from "@wrs/contract/customer";
import { sql } from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { customerBalances } from "./customerBalances.ts";

export const selectCustomers = ({ trx, now }: Pick<TCtx, "trx" | "now">) => {
  const today = manilaDate(now);

  const customers = trx
    .selectFrom("customers as c")
    .innerJoin(customerBalances().as("b"), "b.customerId", "c.id")
    .leftJoin("employees as r", "r.id", "c.rider_id")
    .select((eb) => [
      "c.id",
      "c.first_name as firstName",
      "c.last_name as lastName",
      "c.phone",
      "c.address",
      "c.status",
      "c.rider_id as riderId",
      sql<string | null>`${eb.ref("r.first_name")} || ' ' || ${eb.ref("r.last_name")}`.as("riderName"),
      "c.delivery_interval_days as deliveryIntervalDays",
      "c.credit_enabled as creditEnabled",
      "c.credit_limit as creditLimitOverride",
      eb.fn
        .coalesce(
          "c.credit_limit",
          eb
            .selectFrom("settings as s")
            .select((inner) => sql<number | null>`(${inner.ref("s.value")} #>> '{}')::numeric::integer`.as("creditLimit"))
            .where("s.key", "=", "customer.creditLimit")
            .where("s.effective_from", "<=", now)
            .orderBy("s.effective_from", "desc")
            .limit(1)
            .$asScalar()
        )
        .as("creditLimit"),
      "c.deposit_waived as depositWaived",
      "b.heldByType",
      "b.containersHeld",
      "b.depositOnFile",
      "b.creditBalance",
      sql<TAgingBucket | null>`case
        when ${eb.ref("b.creditBalance")} <= 0 or ${eb.ref("b.oldestUnpaidOn")} is null then null
        when ${today} - ${eb.ref("b.oldestUnpaidOn")} >= 30 then '30+'
        when ${today} - ${eb.ref("b.oldestUnpaidOn")} >= 15 then '15'
        when ${today} - ${eb.ref("b.oldestUnpaidOn")} >= 7 then '7'
        else 'current'
      end`.as("agingBucket"),
      "b.lastDeliveredAt",
      "b.nextDueOn",
      "b.oldestUnpaidOn",
      today.as("today"),
      jsonObjectFrom(
        eb
          .selectFrom("coverage_assignments as assignment")
          .innerJoin("absences as absence", "absence.id", "assignment.absence_id")
          .innerJoin("employees as cover", "cover.id", "assignment.covering_rider_id")
          .select((inner) => [
            "assignment.covering_rider_id as coveringRiderId",
            sql<string>`${inner.ref("cover.first_name")} || ' ' || ${inner.ref("cover.last_name")}`.as("coveringRiderName"),
            "absence.from",
            "absence.to as until",
          ])
          .whereRef("assignment.customer_id", "=", "c.id")
          .where("absence.to", ">=", today)
          .orderBy("absence.from")
          .orderBy("absence.id")
          .limit(1)
      ).as("coverage"),
      "c.created_at as createdAt",
      "c.updated_at as updatedAt",
    ]);

  return trx.selectFrom(customers.as("v")).selectAll("v");
};
