import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { hasErrorCode } from "../../lib/errors/hasErrorCode.ts";

const FOREIGN_KEY_VIOLATION = "23503";

export const deleteUnusedFile = async (trx: Transaction<TDatabase>, id: string) => {
  await sql`savepoint delete_unused_file`.execute(trx);

  try {
    await trx.deleteFrom("files").where("id", "=", id).execute();
  } catch (error) {
    if (!hasErrorCode(error, FOREIGN_KEY_VIOLATION)) {
      throw error;
    }

    await sql`rollback to savepoint delete_unused_file`.execute(trx);

    return false;
  }

  await sql`release savepoint delete_unused_file`.execute(trx);

  return true;
};
