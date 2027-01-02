import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { creditFifo } from "../customer/creditFifo.ts";

type TRiderCreditOptions = { employeeId: Expression<string>; runId: string; periodStart: string; endsAt: Expression<Date> };
type TRiderCredit = { outstanding: number; given: number; applied: number };

export const riderCredit = ({ employeeId, runId, periodStart, endsAt }: TRiderCreditOptions) => {
  const eb = expressionBuilder<TDatabase, never>();

  const outstanding = eb
    .selectFrom(creditFifo(endsAt).as("credit_charge"))
    .innerJoin("deliveries as credit_delivery", "credit_delivery.id", "credit_charge.refId")
    .innerJoin("trips as credit_trip", "credit_trip.id", "credit_delivery.trip_id")
    .select(({ fn }) => fn.sum<number>("credit_charge.unpaid").as("total"))
    .where("credit_charge.refType", "=", "delivery")
    .where("credit_trip.rider_id", "=", employeeId);

  const given = eb
    .selectFrom("deliveries as credit_delivery")
    .innerJoin("trips as credit_trip", "credit_trip.id", "credit_delivery.trip_id")
    .select(({ fn }) => fn.sum<number>("credit_delivery.amount").as("total"))
    .where("credit_trip.rider_id", "=", employeeId)
    .where("credit_delivery.payment_type", "=", "credit")
    .where("credit_delivery.voided_at", "is", null)
    .where("credit_delivery.created_at", ">=", manilaDayStart(periodStart))
    .where("credit_delivery.created_at", "<=", endsAt);

  const applied = eb
    .selectFrom("pay_lines as credit_line")
    .innerJoin("pay_runs as credit_run", "credit_run.id", "credit_line.run_id")
    .select(({ fn }) => fn.sum<number>(sql`${sql.ref("credit_line.credit_held")} - ${sql.ref("credit_line.credit_recovered")}`).as("total"))
    .where("credit_line.employee_id", "=", employeeId)
    .where("credit_run.status", "=", "finalized")
    .where("credit_run.id", "<>", runId);

  return sql<TRiderCredit>`jsonb_build_object(
    'outstanding', coalesce(${outstanding}, 0),
    'given', coalesce(${given}, 0),
    'applied', coalesce(${applied}, 0)
  )`;
};
