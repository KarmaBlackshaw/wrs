import type { TAgingBucket } from "@wrs/contract/customer";
import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { agingBucket } from "../customer/agingBucket.ts";
import { creditFifo } from "../customer/creditFifo.ts";

export const agingTotals = ({ day, asOf }: { day: Expression<string>; asOf?: Expression<Date> }) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom(creditFifo(asOf).as("f"))
    .select(({ ref }) => {
      const bucket = agingBucket({ day, since: manilaDate(ref("f.createdAt")) });
      const sumOf = (name: TAgingBucket) => sql<number>`coalesce(sum(${ref("f.unpaid")}) filter (where ${bucket} = ${name}), 0)::bigint`;

      return ["f.customerId", sumOf("current").as("current"), sumOf("7").as("days7"), sumOf("15").as("days15"), sumOf("30+").as("days30")];
    })
    .where("f.unpaid", ">", 0)
    .groupBy("f.customerId");
