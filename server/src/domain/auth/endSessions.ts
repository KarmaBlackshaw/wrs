import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const endSessions = async (trx: Transaction<TDatabase>, employeeId: string) => {
  await trx.deleteFrom("sessions").where("employee_id", "=", employeeId).execute();
};
