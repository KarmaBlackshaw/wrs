import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TLockedPayRun } from "./lockDraftPayRun.ts";

export const readPayEmployeeIds = async (trx: Transaction<TDatabase>, { id, frequency, periodEnd }: TLockedPayRun) => {
  const eligible = trx
    .selectFrom("pay_plans as p")
    .innerJoin("employees as e", "e.id", "p.employee_id")
    .select("p.employee_id as employeeId")
    .where("e.active", "=", true)
    .where("p.frequency", "=", frequency)
    .where("p.effective_from", "<=", periodEnd)
    .where((eb) => eb.or([eb("p.effective_to", "is", null), eb("p.effective_to", ">=", periodEnd)]));

  const rows = await trx
    .selectFrom("pay_lines as l")
    .select("l.employee_id as employeeId")
    .where("l.run_id", "=", id)
    .union(eligible)
    .orderBy("employeeId")
    .execute();

  return rows.map(({ employeeId }) => employeeId);
};
