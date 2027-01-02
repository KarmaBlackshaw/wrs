import type { TReceivableListQuery, TReceivablePage } from "@wrs/contract/receivable";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { matchesSearch } from "../../lib/lists/matchesSearch.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectReceivables } from "./selectReceivables.ts";
import { toBuckets } from "./toBuckets.ts";
import { toReceivable } from "./toReceivable.ts";

export const listReceivables = async (ctx: TCtx, { query: { page, pageSize, q, aging } }: { query: TReceivableListQuery }): Promise<TReceivablePage> => {
  const owing = selectReceivables(ctx).where("v.creditBalance", ">", 0);

  const rows = owing
    .where((eb) =>
      eb.and([matchesSearch(q, [sql<string>`v."firstName" || ' ' || v."lastName"`, eb.ref("v.phone")]), ...(aging ? [eb("v.agingBucket", "=", aging)] : [])])
    )
    .orderBy("v.creditBalance", "desc")
    .orderBy("v.id");

  const { items, ...paging } = await readPage(ctx.trx, { rows, page, pageSize });

  const totals = await ctx.trx
    .selectFrom(owing.as("owing"))
    .select((eb) => [
      eb.fn.countAll<number>().as("customers"),
      eb.fn.coalesce(eb.fn.sum<number>("owing.creditBalance"), eb.lit(0)).as("balance"),
      eb.fn.coalesce(eb.fn.sum<number>("owing.current"), eb.lit(0)).as("current"),
      eb.fn.coalesce(eb.fn.sum<number>("owing.days7"), eb.lit(0)).as("days7"),
      eb.fn.coalesce(eb.fn.sum<number>("owing.days15"), eb.lit(0)).as("days15"),
      eb.fn.coalesce(eb.fn.sum<number>("owing.days30"), eb.lit(0)).as("days30"),
    ])
    .executeTakeFirstOrThrow();

  return {
    ...paging,
    items: items.map(toReceivable),
    totals: { balance: totals.balance, customers: totals.customers, buckets: toBuckets(totals) },
  };
};
