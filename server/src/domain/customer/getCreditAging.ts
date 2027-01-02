import { AGING_BUCKETS, type TCreditAging } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectCustomers } from "./selectCustomers.ts";
import { toCustomer } from "./toCustomer.ts";

export const getCreditAging = async (ctx: TCtx): Promise<TCreditAging> => {
  const rows = await selectCustomers(ctx)
    .where("v.creditBalance", ">", 0)
    .orderBy("v.oldestUnpaidOn")
    .orderBy("v.lastName", (order) => order.collate("und-x-icu"))
    .orderBy("v.firstName", (order) => order.collate("und-x-icu"))
    .orderBy("v.id")
    .execute();

  const buckets = AGING_BUCKETS.map((bucket) => {
    const customers = rows.filter((row) => row.agingBucket === bucket).map(toCustomer);

    return { bucket, total: customers.reduce((sum, customer) => sum + customer.creditBalance, 0), customers };
  });

  return { buckets, grandTotal: buckets.reduce((sum, { total }) => sum + total, 0) };
};
