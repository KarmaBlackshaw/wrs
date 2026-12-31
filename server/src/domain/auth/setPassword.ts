import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { endSessions } from "./endSessions.ts";
import { hashPassword } from "./hashPassword.ts";

export const setPassword = async (trx: Transaction<TDatabase>, { employeeId, password }: { employeeId: string; password: string }) => {
  const passwordHash = await hashPassword(password);

  await trx
    .insertInto("employee_credentials")
    .values({ employee_id: employeeId, password_hash: passwordHash })
    .onConflict((conflict) => conflict.column("employee_id").doUpdateSet({ password_hash: passwordHash }))
    .execute();

  await endSessions(trx, employeeId);
};
