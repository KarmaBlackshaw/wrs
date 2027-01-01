import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectAbsences } from "./selectAbsences.ts";
import { toAbsence } from "./toAbsence.ts";

export const readAbsences = async (trx: Transaction<TDatabase>, employeeId: string) => {
  const absences = await selectAbsences(trx)
    .where("a.employee_id", "=", employeeId)
    .orderBy("a.from", (order) => order.desc())
    .orderBy("a.id", (order) => order.desc())
    .execute();

  return absences.map(toAbsence);
};
