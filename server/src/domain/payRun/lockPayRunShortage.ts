import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const lockPayRunShortage = async (trx: Transaction<TDatabase>, { runId, shortageId }: { runId: string; shortageId: string }) => {
  const line = await trx
    .selectFrom("pay_lines as l")
    .select("l.employee_id as employeeId")
    .where("l.run_id", "=", runId)
    .where(({ ref }) => sql<boolean>`${ref("l.deductions")} @> jsonb_build_array(jsonb_build_object('kind', 'shortage', 'refId', ${shortageId}::uuid))`)
    .executeTakeFirst();

  const shortage = await trx
    .selectFrom("shortages")
    .select(["id", "deducted_run_id as deductedRunId"])
    .where("id", "=", shortageId)
    .forUpdate()
    .executeTakeFirst();

  if (!line || !shortage) {
    throw new DomainError({ statusCode: 409, code: "shortage.not_in_run", message: "This shortage is not a deduction in this pay run." });
  }

  if (shortage.deductedRunId != null) {
    throw new DomainError({ statusCode: 409, code: "shortage.already_deducted", message: "This shortage was already deducted." });
  }

  return { id: shortage.id, employeeId: line.employeeId };
};
