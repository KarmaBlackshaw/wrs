import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { notFound } from "../../lib/errors/notFound.ts";
import { selectEmployees } from "./selectEmployees.ts";
import { toEmployee } from "./toEmployee.ts";

export const readEmployee = async (trx: Transaction<TDatabase>, employeeId: string | null) => {
  const employee = await selectEmployees(trx).where("e.id", "=", employeeId).executeTakeFirst();

  if (!employee) {
    throw notFound();
  }

  return toEmployee(employee);
};
