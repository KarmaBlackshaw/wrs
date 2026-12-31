import { randomBytes } from "node:crypto";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { hashToken } from "./hashToken.ts";

const TOKEN_BYTES = 32;

export const createSession = async (trx: Transaction<TDatabase>, employeeId: string) => {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");

  await trx
    .insertInto("sessions")
    .values({ token_hash: hashToken(token), employee_id: employeeId, created_at: sql<Date>`now()`, last_used_at: sql<Date>`now()` })
    .execute();

  return token;
};
