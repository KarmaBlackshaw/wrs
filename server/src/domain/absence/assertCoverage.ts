import type { TAbsenceCreate } from "@wrs/contract/employee";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { customerReferenceNotFound } from "../../lib/errors/customerReferenceNotFound.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { readCoveringRiders } from "./readCoveringRiders.ts";

export const assertCoverage = async (trx: Transaction<TDatabase>, { employeeId, from, to, coverage }: TAbsenceCreate) => {
  if (new Set(coverage.map(({ customerId }) => customerId)).size !== coverage.length) {
    throw new DomainError({ statusCode: 422, code: "validation", message: "A customer can only be covered by one rider.", details: { field: "coverage" } });
  }

  const customers = await trx.selectFrom("customers").select("id").where("rider_id", "=", employeeId).execute();
  const customerIds = new Set(customers.map(({ id }) => id));
  const stranger = coverage.find(({ customerId }) => !customerIds.has(customerId));

  if (stranger) {
    throw customerReferenceNotFound({
      message: "This customer isn't assigned to the absent rider.",
      field: "coverage",
      customerId: stranger.customerId,
    });
  }

  const riders = await readCoveringRiders(trx, { employeeId, from, to });
  const riderIds = new Set(riders.map(({ id }) => id));
  const unfit = coverage.find(({ coveringRiderId }) => !riderIds.has(coveringRiderId));

  if (unfit) {
    throw new DomainError({
      statusCode: 422,
      code: "reference.not_found",
      message: "The selected rider can't cover that day.",
      details: { field: "coverage", coveringRiderId: unfit.coveringRiderId },
    });
  }
};
