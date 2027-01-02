import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectPayRuns = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("pay_runs as r")
    .leftJoin("employees as f", "f.id", "r.finalized_by")
    .innerJoinLateral(
      (eb) =>
        eb
          .selectFrom("pay_lines as line")
          .select(({ ref }) => [
            sql<number>`coalesce(sum(${ref("line.base")}::bigint + ${ref("line.incentive")} + ${ref("line.adjustments")}), 0)`.as("gross"),
            sql<number>`coalesce(sum((
              select sum((deduction.entry ->> 'amount')::bigint) from jsonb_array_elements(${ref("line.deductions")}) as deduction (entry)
            )), 0)`.as("deductions"),
            sql<number>`coalesce(sum(${ref("line.net")}), 0)`.as("net"),
          ])
          .whereRef("line.run_id", "=", "r.id")
          .as("total"),
      (join) => join.onTrue()
    )
    .select((eb) => [
      "r.id",
      "r.frequency",
      "r.period_start as periodStart",
      "r.period_end as periodEnd",
      "r.status",
      "r.finalized_by as finalizedById",
      sql<string | null>`${eb.ref("f.first_name")} || ' ' || ${eb.ref("f.last_name")}`.as("finalizedByName"),
      "r.finalized_at as finalizedAt",
      "total.gross as grossTotal",
      "total.deductions as deductionsTotal",
      "total.net as netTotal",
      "r.created_at as createdAt",
      "r.updated_at as updatedAt",
    ]);
