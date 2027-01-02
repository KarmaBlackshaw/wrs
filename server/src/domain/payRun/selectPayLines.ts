import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { sql, type Transaction } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";

export const selectPayLines = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("pay_lines as l")
    .innerJoin("employees as e", "e.id", "l.employee_id")
    .select((eb) => [
      "l.run_id as runId",
      "l.employee_id as employeeId",
      sql<string>`${eb.ref("e.first_name")} || ' ' || ${eb.ref("e.last_name")}`.as("employeeName"),
      "l.days_worked as daysWorked",
      "l.days_worked_override as daysWorkedOverride",
      "l.delivered",
      "l.base",
      "l.incentive",
      jsonArrayFrom(
        eb
          .selectFrom("pay_line_adjustments as adjustment")
          .innerJoin("employees as creator", "creator.id", "adjustment.created_by")
          .select(({ ref }) => [
            "adjustment.id",
            "adjustment.run_id as runId",
            "adjustment.employee_id as employeeId",
            sql<string>`${ref("e.first_name")} || ' ' || ${ref("e.last_name")}`.as("employeeName"),
            "adjustment.amount",
            "adjustment.reason",
            "adjustment.created_by as createdById",
            sql<string>`${ref("creator.first_name")} || ' ' || ${ref("creator.last_name")}`.as("createdByName"),
            isoText(ref("adjustment.created_at")).as("createdAt"),
            isoText(ref("adjustment.updated_at")).as("updatedAt"),
          ])
          .whereRef("adjustment.run_id", "=", "l.run_id")
          .whereRef("adjustment.employee_id", "=", "l.employee_id")
          .orderBy("adjustment.created_at")
          .orderBy("adjustment.id")
      ).as("adjustments"),
      "l.adjustments as adjustmentsTotal",
      sql<TPayLineDeduction[]>`(
        select coalesce(
          jsonb_agg(
            jsonb_build_object(
              'kind', deduction.entry -> 'kind',
              'amount', deduction.entry -> 'amount',
              'refId', deduction.entry -> 'refId',
              'note', deduction.entry -> 'note'
            )
            order by deduction.position
          ),
          '[]'::jsonb
        )
        from jsonb_array_elements(${eb.ref("l.deductions")}) with ordinality as deduction (entry, position)
      )`.as("deductions"),
      "l.credit_held as creditHeld",
      "l.credit_recovered as creditRecovered",
      "l.paid_leave_days as paidLeaveDays",
      "l.unpaid_leave_days as unpaidLeaveDays",
      "l.carried_over as carriedOver",
      "l.net",
    ]);
