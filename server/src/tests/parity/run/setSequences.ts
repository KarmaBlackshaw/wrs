import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TSequences } from "../types.ts";

export const setSequences = async ({ db, sequences }: { db: Kysely<TDatabase>; sequences: TSequences }) => {
  await sql`
    select setval(format('public.%I', s.key)::regclass, coalesce(s.value::bigint, 1), s.value is not null)
    from jsonb_each_text(${JSON.stringify(sequences)}::jsonb) s
  `.execute(db);
};
