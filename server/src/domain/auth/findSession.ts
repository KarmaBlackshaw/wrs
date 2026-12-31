import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { hashToken } from "./hashToken.ts";

export type TSession = { employeeId: string; tokenHash: Buffer };

const IS_UNEXPIRED = sql<boolean>`last_used_at > now() - interval '30 days'`;

const IS_DUE_FOR_TOUCH = sql<boolean>`last_used_at <= now() - interval '1 hour'`;

export const findSession = async (db: Kysely<TDatabase>, token: string): Promise<TSession | undefined> => {
  const tokenHash = hashToken(token);

  const session = await db
    .selectFrom("sessions")
    .select(["employee_id", IS_DUE_FOR_TOUCH.as("is_due_for_touch")])
    .where("token_hash", "=", tokenHash)
    .where(IS_UNEXPIRED)
    .executeTakeFirst();

  if (session == null) {
    return undefined;
  }

  if (session.is_due_for_touch) {
    await db
      .updateTable("sessions")
      .set({ last_used_at: sql<Date>`now()` })
      .where("token_hash", "=", tokenHash)
      .where(IS_UNEXPIRED)
      .where(IS_DUE_FOR_TOUCH)
      .execute();
  }

  return { employeeId: session.employee_id, tokenHash };
};
