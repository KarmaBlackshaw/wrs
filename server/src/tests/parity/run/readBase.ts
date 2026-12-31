import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readKnownIds } from "./readKnownIds.ts";
import { readSignatures } from "./readSignatures.ts";
import type { TBase } from "./types.ts";

export const readBase = async (untouchedCopy: Kysely<TDatabase>): Promise<TBase> => {
  const signatures = await readSignatures(untouchedCopy);
  const ids = await readKnownIds(untouchedCopy);

  const { rows } = await sql<{ name: string; position: number | null }>`
    select sequencename as name, last_value as position from pg_sequences where schemaname = 'public'
  `.execute(untouchedCopy);

  return { signatures, ids, sequences: Object.fromEntries(rows.map(({ name, position }) => [name, position])) };
};
