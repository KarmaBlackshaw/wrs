import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TReadAfterPlanting = {
  db: Kysely<TDatabase>;
  statement: string;
  read: (db: Kysely<TDatabase>) => Promise<string[]>;
};

export const readAfterPlanting = async ({ db, statement, read }: TReadAfterPlanting) => {
  const trx = await db.startTransaction().execute();

  try {
    await sql.raw(statement).execute(trx);
    const lines = await read(trx);

    return lines;
  } finally {
    await trx.rollback().execute();
  }
};
