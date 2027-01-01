import { randomUUID } from "node:crypto";
import type { TAbsenceCreate } from "@wrs/contract/employee";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { employeeReferenceNotFound } from "../../lib/errors/employeeReferenceNotFound.ts";
import { lockEmployee } from "../employee/lockEmployee.ts";
import { assertCoverage } from "./assertCoverage.ts";
import { assertDayOrder } from "./assertDayOrder.ts";
import { readAbsence } from "./readAbsence.ts";

export const createAbsence = async ({ trx, actor, now }: TCtx, { body }: { body: TAbsenceCreate }) => {
  const { from, to, coverage } = body;
  assertDayOrder(body);
  const employeeId = await lockEmployee(trx, body.employeeId, employeeReferenceNotFound);

  const overlap = await trx
    .selectFrom("absences")
    .select(["id", "from", "to"])
    .where("employee_id", "=", employeeId)
    .where("from", "<=", to)
    .where("to", ">=", from)
    .orderBy("from")
    .orderBy("id")
    .limit(1)
    .executeTakeFirst();

  if (overlap) {
    throw new DomainError({
      statusCode: 409,
      code: "conflict",
      message: "This employee is already absent on some of these days.",
      details: { absenceId: overlap.id, from: overlap.from, to: overlap.to },
    });
  }

  await assertCoverage(trx, { employeeId, from, to, coverage });

  const id = randomUUID();
  await trx.insertInto("absences").values({ id, employee_id: employeeId, from, to, created_by: actor.id, created_at: now }).execute();

  if (coverage.length > 0) {
    await trx
      .insertInto("coverage_assignments")
      .values(coverage.map(({ customerId, coveringRiderId }) => ({ absence_id: id, customer_id: customerId, covering_rider_id: coveringRiderId })))
      .execute();
  }

  return readAbsence(trx, id);
};
