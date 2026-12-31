import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { notFound } from "../../lib/errors/notFound.ts";

export const lockEmployee = async (trx: Transaction<TDatabase>, employeeId: string | null) => {
  const employee = await trx.selectFrom("employees").select("id").where("id", "=", employeeId).forUpdate().executeTakeFirst();

  if (!employee) {
    throw notFound();
  }

  return employee.id;
};
