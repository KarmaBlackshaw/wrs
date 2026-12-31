import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readNodeObjects = async (db: Kysely<TDatabase>) => {
  const { rows } = await sql<{ object: string }>`
    with user_schemas as (
      select oid, nspname from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema'
    ), extension_members as (
      select classid, objid from pg_depend where deptype = 'e'
    )
    select 'schema ' || nspname as object from user_schemas
    union all
    select 'extension ' || extname from pg_extension
    union all
    select format('function %s.%s(%s)', s.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
    from pg_proc p
    join user_schemas s on s.oid = p.pronamespace
    where not exists (select from extension_members e where e.classid = 'pg_proc'::regclass and e.objid = p.oid)
    union all
    select format('%s %s.%s', case c.relkind when 'v' then 'view' else 'materialized view' end, s.nspname, c.relname)
    from pg_class c
    join user_schemas s on s.oid = c.relnamespace
    where c.relkind in ('v', 'm') and not exists (select from extension_members e where e.classid = 'pg_class'::regclass and e.objid = c.oid)
    union all
    select format('policy %s.%s.%s', schemaname, tablename, policyname) from pg_policies
    union all
    select format('row level security %s.%s', s.nspname, c.relname)
    from pg_class c
    join user_schemas s on s.oid = c.relnamespace
    where c.relrowsecurity
    union all
    select format('updated_at without trigger %s.%s', s.nspname, c.relname)
    from pg_class c
    join user_schemas s on s.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'updated_at' and not a.attisdropped
    where c.relkind in ('r', 'p') and not exists (
      select from pg_trigger t where t.tgrelid = c.oid and t.tgfoid = 'app.touch_updated_at'::regproc and t.tgenabled <> 'D'
    )
  `.execute(db);

  return rows.map(({ object }) => object).sort();
};
