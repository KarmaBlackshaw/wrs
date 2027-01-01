import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TReadFileLockPidOptions = { db: Kysely<TDatabase>; id: string };

export const readFileLockPid = async ({ db, id }: TReadFileLockPidOptions) => {
  const { rows } = await sql<{ pid: number }>`
    select l.pid from pg_locks l
    where l.locktype = 'advisory' and l.granted
      and ((l.classid::bigint << 32) | l.objid::bigint) = hashtextextended(${`wrs.file:${id}`}::text, 0)
  `.execute(db);

  return rows[0]?.pid;
};
