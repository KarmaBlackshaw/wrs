import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const storePasswordHash = async (trx: Transaction<TDatabase>, { employeeId, passwordHash }: { employeeId: string; passwordHash: string }) => {
  await trx
    .insertInto("employee_credentials")
    .values({ employee_id: employeeId, password_hash: passwordHash })
    .onConflict((conflict) => conflict.column("employee_id").doUpdateSet({ password_hash: passwordHash }))
    .execute();
};
