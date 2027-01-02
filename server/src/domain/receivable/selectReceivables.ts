import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { selectCustomers } from "../customer/selectCustomers.ts";
import { agingTotals } from "./agingTotals.ts";

export const selectReceivables = (ctx: Pick<TCtx, "trx" | "now">) =>
  selectCustomers(ctx)
    .leftJoin(agingTotals({ day: manilaDate(ctx.now) }).as("a"), "a.customerId", "v.id")
    .clearSelect()
    .select((eb) => [
      "v.id as customerId",
      sql<string>`v."firstName" || ' ' || v."lastName"`.as("name"),
      "v.phone",
      "v.creditBalance",
      "v.creditLimit",
      "v.agingBucket",
      "v.oldestUnpaidOn",
      eb
        .selectFrom("payments as p")
        .select((inner) => inner.fn.max("p.created_at").as("paidAt"))
        .whereRef("p.customer_id", "=", "v.id")
        .where("p.voided_at", "is", null)
        .as("lastPaymentAt"),
      eb.fn.coalesce("a.current", eb.lit(0)).as("current"),
      eb.fn.coalesce("a.days7", eb.lit(0)).as("days7"),
      eb.fn.coalesce("a.days15", eb.lit(0)).as("days15"),
      eb.fn.coalesce("a.days30", eb.lit(0)).as("days30"),
    ]);
