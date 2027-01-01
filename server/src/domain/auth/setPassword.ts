import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { lockEmployee } from "../employee/lockEmployee.ts";
import { endSessions } from "./endSessions.ts";
import { hashPassword } from "./hashPassword.ts";
import { storePasswordHash } from "./storePasswordHash.ts";

export const setPassword = async (trx: Transaction<TDatabase>, { employeeId, password }: { employeeId: string | null; password: string }) => {
  const passwordHash = await hashPassword(password);
  const lockedId = await lockEmployee(trx, employeeId);

  await storePasswordHash(trx, { employeeId: lockedId, passwordHash });
  await endSessions(trx, lockedId);
};
