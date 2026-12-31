with old_schema as (
  select n.oid, n.nspname::text collate "C" as name
  from pg_catalog.pg_namespace n
  where n.nspname in ('api', 'app', 'public')
),
old_function as (
  select
    s.name || '.' || p.proname as name,
    string_agg(
      concat_ws(
        E'\n',
        pg_catalog.pg_get_functiondef(p.oid),
        'anon=' || pg_catalog.has_function_privilege('anon', p.oid, 'execute'),
        'authenticated=' || pg_catalog.has_function_privilege('authenticated', p.oid, 'execute')
      ),
      E'\n'
      order by pg_catalog.pg_get_function_identity_arguments(p.oid) collate "C"
    ) as source
  from pg_catalog.pg_proc p
  join old_schema s on s.oid = p.pronamespace
  where s.name in ('api', 'app') and p.prokind in ('f', 'p')
  group by s.name, p.proname
),
old_view as (
  select
    s.name || '.' || c.relname as name,
    concat_ws(
      E'\n',
      pg_catalog.pg_get_viewdef(c.oid),
      (select string_agg(o.option, E'\n' order by o.option collate "C") from unnest(c.reloptions) as o (option))
    ) as source
  from pg_catalog.pg_class c
  join old_schema s on s.oid = c.relnamespace
  where c.relkind = 'v'
),
old_table as (
  select
    s.name || '.' || c.relname as name,
    concat_ws(
      E'\n',
      '[columns]',
      'row security ' || c.relrowsecurity || ' forced ' || c.relforcerowsecurity,
      (
        select string_agg(
          format(
            '%I %s%s%s%s',
            a.attname,
            pg_catalog.format_type(a.atttypid, a.atttypmod),
            case when a.attnotnull then ' not null' else '' end,
            case when a.attidentity <> '' then ' identity ' || a.attidentity::text else '' end,
            case when a.attgenerated <> '' then ' generated ' || a.attgenerated::text else '' end
          ),
          E'\n'
          order by a.attnum
        )
        from pg_catalog.pg_attribute a
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      ),
      '[constraints]',
      (
        select string_agg(k.conname || ' ' || pg_catalog.pg_get_constraintdef(k.oid), E'\n' order by k.conname collate "C")
        from pg_catalog.pg_constraint k
        where k.conrelid = c.oid
      ),
      '[indexes]',
      (
        select string_agg(pg_catalog.pg_get_indexdef(i.indexrelid), E'\n' order by x.relname collate "C")
        from pg_catalog.pg_index i
        join pg_catalog.pg_class x on x.oid = i.indexrelid
        where i.indrelid = c.oid
      ),
      '[defaults]',
      (
        select string_agg(format('%I %s', a.attname, pg_catalog.pg_get_expr(d.adbin, d.adrelid)), E'\n' order by a.attnum)
        from pg_catalog.pg_attrdef d
        join pg_catalog.pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
        where d.adrelid = c.oid
      ),
      '[triggers]',
      (
        select string_agg(pg_catalog.pg_get_triggerdef(t.oid) || ' enabled ' || t.tgenabled::text, E'\n' order by t.tgname collate "C")
        from pg_catalog.pg_trigger t
        join pg_catalog.pg_proc f on f.oid = t.tgfoid
        join pg_catalog.pg_namespace fn on fn.oid = f.pronamespace
        where t.tgrelid = c.oid and not t.tgisinternal and fn.nspname <> 'parity'
      ),
      '[policies]',
      (
        select string_agg(
          concat_ws(' ', p.policyname, p.permissive, p.cmd, p.roles::text, p.qual, p.with_check),
          E'\n'
          order by p.policyname collate "C"
        )
        from pg_catalog.pg_policies p
        where p.schemaname = s.name and p.tablename = c.relname
      )
    ) as source
  from pg_catalog.pg_class c
  join old_schema s on s.oid = c.relnamespace
  where c.relkind = 'r' and s.name = 'public'
),
old_type as (
  select
    s.name || '.' || t.typname as name,
    case t.typtype
      when 'e' then (
        select 'enum ' || string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder)
        from pg_catalog.pg_enum e
        where e.enumtypid = t.oid
      )
      when 'd' then concat_ws(
        ' ',
        'domain',
        pg_catalog.format_type(t.typbasetype, t.typtypmod),
        case when t.typnotnull then 'not null' end,
        'default ' || t.typdefault,
        (
          select string_agg(k.conname || ' ' || pg_catalog.pg_get_constraintdef(k.oid), ' ' order by k.conname collate "C")
          from pg_catalog.pg_constraint k
          where k.contypid = t.oid
        )
      )
      else (
        select 'composite ' || string_agg(format('%I %s', a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod)), ', ' order by a.attnum)
        from pg_catalog.pg_attribute a
        where a.attrelid = t.typrelid and a.attnum > 0 and not a.attisdropped
      )
    end as source
  from pg_catalog.pg_type t
  join old_schema s on s.oid = t.typnamespace
  left join pg_catalog.pg_class c on c.oid = t.typrelid
  where t.typtype in ('e', 'd') or (t.typtype = 'c' and c.relkind = 'c')
),
reference_row as (
  select 'public.permissions' as name, to_jsonb(t) as cells from public.permissions t
  union all
  select 'public.roles', to_jsonb(t) from public.roles t
  union all
  select 'public.role_permissions', to_jsonb(t) from public.role_permissions t
  union all
  select 'public.attachment_record_types', to_jsonb(t) from public.attachment_record_types t
),
old_rows as (
  select r.name, string_agg(r.cells::text, E'\n' order by r.cells::text collate "C") as source
  from (select name, cells - 'created_at' - 'updated_at' as cells from reference_row) r
  group by r.name
),
old_object as (
  select 'function' as kind, name, source from old_function
  union all
  select 'view', name, source from old_view
  union all
  select 'table', name, source from old_table
  union all
  select 'type', name, source from old_type
  union all
  select 'rows', name, source from old_rows
)
select kind, name, source
from old_object
order by kind collate "C", name collate "C";
