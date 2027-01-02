import type { TAgingBucket } from "@wrs/contract/customer";
import { sql, type Expression } from "kysely";

export const agingBucket = ({ day, since }: { day: Expression<string>; since: Expression<string | null> }) =>
  sql<TAgingBucket>`case
    when ${day} - ${since} >= 30 then '30+'
    when ${day} - ${since} >= 15 then '15'
    when ${day} - ${since} >= 7 then '7'
    else 'current'
  end`;
