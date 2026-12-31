import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { dumpRows } from "../../../db/local/dumpRows.ts";
import { IS_STORABLE_UPLOAD, MAPPED_TABLES } from "./readMappedRows.ts";

const readLeftOutUploads = async (oracle: Kysely<TDatabase>) => {
  const { rows } = await sql<{ name: string }>`
    select name from storage.objects where bucket_id = 'files' and ${sql.raw(IS_STORABLE_UPLOAD)} is not true order by name collate "C"
  `.execute(oracle);

  return rows.map(({ name }) => `public.file_objects leaves out upload ${name}: it has no type or no whole number as size.`);
};

export const refreshMappedTables = async ({ oracle, node }: { oracle: Kysely<TDatabase>; node: Kysely<TDatabase> }): Promise<string[]> => {
  for (const { table, query } of MAPPED_TABLES) {
    const target = sql.table(table);
    const rows = await dumpRows({ db: oracle, query });
    await sql`delete from ${target}`.execute(node);
    await sql`insert into ${target} select * from json_populate_recordset(null::${target}, ${rows})`.execute(node);
  }

  const notes = await readLeftOutUploads(oracle);

  return notes;
};
