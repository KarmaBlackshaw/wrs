import type { TInstallment, TLoan } from "@wrs/contract/loan";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { loanSchedule } from "./loanSchedule.ts";

export const selectLoans = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("loans as l")
    .innerJoin("employees as e", "e.id", "l.employee_id")
    .leftJoin("employees as a", "a.id", "l.approved_by")
    .select((eb) => [
      "l.id",
      "l.employee_id as employeeId",
      sql<string>`${eb.ref("e.first_name")} || ' ' || ${eb.ref("e.last_name")}`.as("employeeName"),
      "l.type",
      "l.principal",
      "l.rate_pct as ratePct",
      "l.method",
      "l.term_months as termMonths",
      "l.status",
      sql<number>`${eb.ref("l.principal")} - coalesce(${eb
        .selectFrom("installments as settled")
        .select((inner) => inner.fn.sum<number>("settled.principal_part").as("total"))
        .whereRef("settled.loan_id", "=", "l.id")
        .where("settled.paid", "=", true)}, 0)`.as("balance"),
      eb
        .selectFrom("installments as upcoming")
        .select((inner) =>
          sql<TInstallment>`jsonb_build_object(
            'loanId', ${inner.ref("upcoming.loan_id")},
            'seq', ${inner.ref("upcoming.seq")},
            'due', ${inner.ref("upcoming.due")},
            'principalPart', ${inner.ref("upcoming.principal_part")},
            'interestPart', ${inner.ref("upcoming.interest_part")},
            'paid', ${inner.ref("upcoming.paid")},
            'payRunId', ${inner.ref("upcoming.pay_run_id")}
          )`.as("installment")
        )
        .whereRef("upcoming.loan_id", "=", "l.id")
        .where("upcoming.paid", "=", false)
        .orderBy("upcoming.seq")
        .limit(1)
        .as("nextInstallment"),
      eb
        .selectFrom(
          loanSchedule({ principal: eb.ref("l.principal"), ratePct: eb.ref("l.rate_pct"), method: eb.ref("l.method"), termMonths: eb.ref("l.term_months") }).as(
            "s"
          )
        )
        .select(
          sql<TLoan["preview"]>`jsonb_build_object(
            'totalInterest', sum(s."interestPart"),
            'installment', floor((${eb.ref("l.principal")} + sum(s."interestPart"))::numeric / count(*) + 0.5)::bigint
          )`.as("preview")
        )
        .$asScalar()
        .$notNull()
        .as("preview"),
      "l.authorization_file_id as authorizationFileId",
      "l.approved_by as approvedById",
      sql<string | null>`${eb.ref("a.first_name")} || ' ' || ${eb.ref("a.last_name")}`.as("approvedByName"),
      "l.released_at as releasedAt",
      "l.decided_at as decidedAt",
      "l.decision_reason as decisionReason",
      "l.created_at as createdAt",
      "l.updated_at as updatedAt",
    ]);
