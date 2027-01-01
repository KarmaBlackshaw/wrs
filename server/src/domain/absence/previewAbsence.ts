import type { TAbsencePreviewBody } from "@wrs/contract/employee";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { employeeReferenceNotFound } from "../../lib/errors/employeeReferenceNotFound.ts";
import { customerBalances } from "../customer/customerBalances.ts";
import { assertDayOrder } from "./assertDayOrder.ts";
import { readCoveringRiders } from "./readCoveringRiders.ts";

export const previewAbsence = async ({ trx }: TCtx, { body }: { body: TAbsencePreviewBody }) => {
  const { from, to } = body;
  assertDayOrder(body);
  const employee = await trx.selectFrom("employees").select("id").where("id", "=", body.employeeId).executeTakeFirst();

  if (!employee) {
    throw employeeReferenceNotFound();
  }

  const due = await trx
    .selectFrom("customers as c")
    .innerJoin(customerBalances().as("b"), "b.customerId", "c.id")
    .select((eb) => ["c.id", sql<string>`${eb.ref("c.first_name")} || ' ' || ${eb.ref("c.last_name")}`.as("name")])
    .where("c.rider_id", "=", employee.id)
    .where((eb) => eb.or([eb("b.nextDueOn", "is", null), eb("b.nextDueOn", "<=", to)]))
    .orderBy("c.id")
    .execute();

  const riders = await readCoveringRiders(trx, { employeeId: employee.id, from, to });

  if (due.length > 0 && riders.length === 0) {
    throw new DomainError({ statusCode: 409, code: "conflict", message: "No other rider is working that day.", details: { customers: due.length } });
  }

  const assignments = due.flatMap((customer, index) => {
    const rider = riders[index % riders.length];

    return rider ? [{ customerId: customer.id, customerName: customer.name, coveringRiderId: rider.id, coveringRiderName: rider.name }] : [];
  });

  return { assignments, riders };
};
