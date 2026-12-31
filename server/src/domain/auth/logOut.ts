import type { Kysely } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const logOut = async (db: Kysely<TDatabase>, tokenHash: Buffer) => {
  await db.deleteFrom("sessions").where("token_hash", "=", tokenHash).execute();
};
