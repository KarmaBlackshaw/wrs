import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { loanSchedule } from "./loanSchedule.ts";

export const selectDatedSchedule = (trx: Transaction<TDatabase>, { loanId, startsAt }: { loanId: string; startsAt: Date }) =>
  trx
    .selectFrom("loans as l")
    .innerJoinLateral(
      ({ ref }) =>
        loanSchedule({ principal: ref("l.principal"), ratePct: ref("l.rate_pct"), method: ref("l.method"), termMonths: ref("l.term_months") }).as("s"),
      (join) => join.onTrue()
    )
    .select((eb) => [
      "l.id as loanId",
      "s.seq",
      sql<string>`(${manilaDate(startsAt)} + make_interval(months => case when ${eb.ref("l.term_months")} is null then 0 else ${eb.ref("s.seq")} end))::date`.as(
        "due"
      ),
      "s.principalPart",
      "s.interestPart",
      sql<boolean>`false`.as("paid"),
      sql<string | null>`null::uuid`.as("payRunId"),
    ])
    .where("l.id", "=", loanId)
    .orderBy("s.seq");
