import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TSignature, TSignatures } from "./types.ts";

export const readSignatures = async (db: Kysely<TDatabase>): Promise<TSignatures> => {
  const { rows } = await sql<TSignature & { name: string }>`
    select
      p.proname as name,
      p.prorettype = 'void'::regtype as "isVoid",
      (
        select coalesce(
          jsonb_agg(
            jsonb_build_object('name', a.name, 'type', format_type(a.type, null), 'hasDefault', a.position > p.pronargs - p.pronargdefaults)
            order by a.position
          ),
          '[]'
        )
        from unnest(p.proargnames, p.proargtypes::oid[]) with ordinality a (name, type, position)
      ) as args
    from pg_proc p
    where p.pronamespace = 'api'::regnamespace
    order by p.proname collate "C"
  `.execute(db);

  return new Map(rows.map(({ name, ...signature }) => [name, signature]));
};
