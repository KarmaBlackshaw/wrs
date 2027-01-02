import type { TAgingBucket } from "@wrs/contract/customer";
import { AGING_LABEL } from "@wrs/contract/labels/customer";
import { sql } from "kysely";
import { manilaDate } from "../../../lib/dates/manilaDate.ts";
import { creditFifo } from "../../customer/creditFifo.ts";
import { defineReport } from "../defineReport.ts";

export const creditAging = defineReport({
  columns: {
    customer: { label: "Customer", format: "text" },
    rider: { label: "Rider", format: "text" },
    bucket: { label: "Bucket", format: "text" },
    balance: { label: "Balance", format: "money" },
  },
  readRows: async ({ trx }, { to, lastMoment }) => {
    const debts = trx
      .selectFrom(creditFifo(sql.val(lastMoment)).as("f"))
      .select(({ fn, ref }) => [
        "f.customerId",
        fn.sum<number>("f.unpaid").as("balance"),
        sql<number>`${to}::date - min(${manilaDate(ref("f.createdAt"))})`.as("age"),
      ])
      .where("f.unpaid", ">", 0)
      .groupBy("f.customerId");

    const bucketRank = sql<number>`width_bucket(${sql.ref("a.age")}, array[7, 15, 30])`;

    const debtors = await trx
      .selectFrom(debts.as("a"))
      .innerJoin("customers as c", "c.id", "a.customerId")
      .leftJoin("employees as r", "r.id", "c.rider_id")
      .select(({ ref }) => [
        sql<string>`${ref("c.first_name")} || ' ' || ${ref("c.last_name")}`.as("customer"),
        sql<string | null>`${ref("r.first_name")} || ' ' || ${ref("r.last_name")}`.as("rider"),
        sql<TAgingBucket>`(array['current', '7', '15', '30+'])[${bucketRank} + 1]`.as("bucket"),
        "a.balance",
      ])
      .orderBy(bucketRank)
      .orderBy("a.age", "desc")
      .orderBy("c.last_name", (order) => order.collate("und-x-icu"))
      .orderBy("c.first_name", (order) => order.collate("und-x-icu"))
      .orderBy("c.id")
      .execute();

    return debtors.map(({ customer, rider, bucket, balance }) => ({ customer, rider, bucket: AGING_LABEL[bucket], balance }));
  },
});
