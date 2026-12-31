import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { toSourceQuery } from "../../../db/local/toSourceQuery.ts";
import type { TCells, TMappedRows } from "../types.ts";

export const IS_STORABLE_UPLOAD = "((metadata ->> 'mimetype') is not null and (metadata ->> 'size') ~ '^[0-9]+$')";

export const MAPPED_TABLES = [
  { table: "public.employee_credentials", key: "employee_id", query: toSourceQuery("employee_credentials") },
  { table: "public.file_objects", key: "id", query: `${toSourceQuery("file_objects")} and ${IS_STORABLE_UPLOAD}` },
];

export const readMappedRows = async (db: Kysely<TDatabase>): Promise<TMappedRows> => {
  const mapped: TMappedRows = {};

  for (const { table, key, query } of MAPPED_TABLES) {
    const { rows } = await sql<{ key: string; cells: TCells }>`
      select r.${sql.id(key)}::text as key, parity.cells(r) as cells from (${sql.raw(query)}) r
    `.execute(db);

    mapped[table] = Object.fromEntries(rows.map(({ key, cells }) => [key, cells]));
  }

  return mapped;
};
