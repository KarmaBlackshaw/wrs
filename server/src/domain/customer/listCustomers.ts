import type { TCustomerListQuery } from "@wrs/contract/customer";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { matchesSearch } from "../../lib/lists/matchesSearch.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectCustomers } from "./selectCustomers.ts";
import { toCustomer } from "./toCustomer.ts";

export const listCustomers = async (ctx: TCtx, { query }: { query: TCustomerListQuery }) => {
  const { page, pageSize, q, scope, show, riderId, balance, aging } = query;

  const rows = selectCustomers(ctx)
    .where((eb) =>
      eb.and([
        matchesSearch(q, [sql<string>`v."firstName" || ' ' || v."lastName"`, eb.ref("v.phone"), eb.ref("v.address"), eb.ref("v.riderName")]),
        ...(scope === "mine" ? [eb("v.riderId", "=", ctx.actor.id)] : []),
        ...(show === "open" ? [eb("v.riderId", "is", null)] : []),
        ...(show === "pending" ? [eb("v.status", "=", "pending")] : []),
        ...(show === "overdue" ? [eb("v.nextDueOn", "<", eb.ref("v.today"))] : []),
        ...(riderId ? [eb("v.riderId", "=", riderId)] : []),
        ...(balance === "owing" ? [eb("v.creditBalance", ">", 0)] : []),
        ...(aging ? [eb("v.agingBucket", "=", aging)] : []),
      ])
    )
    .orderBy("v.createdAt", "desc")
    .orderBy("v.id", "desc");

  const { items, ...totals } = await readPage(ctx.trx, { rows, page, pageSize });

  return { ...totals, items: items.map(toCustomer) };
};
