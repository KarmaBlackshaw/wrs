import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

export const assertPayLine = async (trx: Transaction<TDatabase>, { runId, employeeId }: { runId: string; employeeId: string }) => {
  const line = await trx.selectFrom("pay_lines").select("employee_id").where("run_id", "=", runId).where("employee_id", "=", employeeId).executeTakeFirst();

  if (!line) {
    throw referenceNotFound({ message: "The employee has no line in this pay run.", field: "employeeId" });
  }
};
