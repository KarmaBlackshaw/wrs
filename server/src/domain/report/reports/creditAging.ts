import { AGING_BUCKETS } from "@wrs/contract/customer";
import { AGING_LABEL } from "@wrs/contract/labels/customer";
import { sql } from "kysely";
import { manilaDate } from "../../../lib/dates/manilaDate.ts";
import { agingBucket } from "../../customer/agingBucket.ts";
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
        sql<string>`min(${manilaDate(ref("f.createdAt"))})`.as("oldestUnpaidOn"),
      ])
      .where("f.unpaid", ">", 0)
      .groupBy("f.customerId");

    const oldestBucket = agingBucket({ day: sql<string>`${to}::date`, since: sql.ref("a.oldestUnpaidOn") });

    const debtors = await trx
      .selectFrom(debts.as("a"))
      .innerJoin("customers as c", "c.id", "a.customerId")
      .leftJoin("employees as r", "r.id", "c.rider_id")
      .select(({ ref }) => [
        sql<string>`${ref("c.first_name")} || ' ' || ${ref("c.last_name")}`.as("customer"),
        sql<string | null>`${ref("r.first_name")} || ' ' || ${ref("r.last_name")}`.as("rider"),
        oldestBucket.as("bucket"),
        "a.balance",
      ])
      .orderBy(sql`array_position(array[${sql.join(AGING_BUCKETS)}], ${oldestBucket})`)
      .orderBy("a.oldestUnpaidOn")
      .orderBy("c.last_name", (order) => order.collate("und-x-icu"))
      .orderBy("c.first_name", (order) => order.collate("und-x-icu"))
      .orderBy("c.id")
      .execute();

    return debtors.map(({ customer, rider, bucket, balance }) => ({ customer, rider, bucket: AGING_LABEL[bucket], balance }));
  },
});
