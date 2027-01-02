import { AGING_BUCKETS } from "@wrs/contract/customer";
import type { TStatement, TStatementQuery } from "@wrs/contract/receivable";
import { sql, type Expression } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readCustomer } from "../customer/readCustomer.ts";
import { agingTotals } from "./agingTotals.ts";
import { receivableEntries } from "./receivableEntries.ts";
import { toBuckets } from "./toBuckets.ts";

export const getCustomerStatement = async (ctx: TCtx, { id, query: { from, to } }: { id: string | null; query: TStatementQuery }): Promise<TStatement> => {
  const { id: customerId, firstName, lastName, phone, creditLimit } = await readCustomer(ctx, id);

  const asOf = sql<Date>`${manilaDayStart(sql<string>`(${to}::date + 1)`)} - interval '1 millisecond'`;
  const entries = receivableEntries({ customerId, asOf }).as("e");
  const isInPeriod = (at: Expression<Date>) => sql<boolean>`${manilaDate(at)} >= ${from}::date`;

  const totals = await ctx.trx
    .selectFrom(entries)
    .select(({ ref }) => {
      const net = sql<number>`${ref("e.charge")} - ${ref("e.credit")}`;
      const isListed = isInPeriod(ref("e.at"));

      return [
        sql<number>`coalesce(sum(${net}) filter (where not ${isListed}), 0)`.as("openingBalance"),
        sql<number>`coalesce(sum(${ref("e.charge")}) filter (where ${isListed}), 0)`.as("totalCharges"),
        sql<number>`coalesce(sum(${ref("e.credit")}) filter (where ${isListed}), 0)`.as("totalCredits"),
        sql<number>`coalesce(sum(${net}), 0)`.as("closingBalance"),
      ];
    })
    .executeTakeFirstOrThrow();

  const listed = await ctx.trx
    .selectFrom(entries)
    .select(["e.id", "e.refType", "e.kind", "e.occurredAt", "e.description", "e.charge", "e.credit", "e.balance"])
    .where(({ ref }) => isInPeriod(ref("e.at")))
    .orderBy("e.position")
    .execute();

  const sums = await ctx.trx
    .selectFrom(agingTotals({ day: sql<string>`${to}::date`, asOf }).as("a"))
    .selectAll("a")
    .where("a.customerId", "=", customerId)
    .executeTakeFirst();

  const buckets = toBuckets(sums);

  return {
    customer: { customerId, name: `${firstName} ${lastName}`, phone, creditLimit },
    from,
    to,
    ...totals,
    entries: listed,
    aging: AGING_BUCKETS.map((bucket) => ({ bucket, total: buckets[bucket] })),
    generatedAt: ctx.now.toISOString(),
  };
};
