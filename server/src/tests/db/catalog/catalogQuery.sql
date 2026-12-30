select 'table ' || c.relname as object, format('kind=%s persistence=%s options=%s', c.relkind, c.relpersistence, c.reloptions) as definition
from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'f')
union all
select format('column %s.%s', c.relname, a.attname),
  concat_ws(' ', row_number() over (partition by c.oid order by a.attnum), format_type(a.atttypid, a.atttypmod), case when a.attnotnull then 'not null' end, 'identity=' || nullif(a.attidentity::text, ''), 'generated=' || nullif(a.attgenerated::text, ''),
    'collate ' || (select n.collname from pg_collation n join pg_type t on t.oid = a.atttypid where n.oid = a.attcollation and n.oid <> t.typcollation))
from pg_attribute a join pg_class c on c.oid = a.attrelid
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
union all
select format('default %s.%s', c.relname, a.attname), pg_get_expr(d.adbin, d.adrelid)
from pg_attrdef d join pg_class c on c.oid = d.adrelid join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where c.relnamespace = 'public'::regnamespace
union all
select format('constraint %s.%s', c.relname, o.conname), pg_get_constraintdef(o.oid) || case when o.convalidated then '' else ' not validated' end || case when o.conenforced then '' else ' not enforced' end
from pg_constraint o join pg_class c on c.oid = o.conrelid where o.connamespace = 'public'::regnamespace
union all
select 'index ' || i.relname, pg_get_indexdef(x.indexrelid) || case when x.indisvalid then '' else ' invalid' end
from pg_index x join pg_class i on i.oid = x.indexrelid where i.relnamespace = 'public'::regnamespace
union all
select format('trigger %s.%s', c.relname, t.tgname), pg_get_triggerdef(t.oid) || ' enabled=' || t.tgenabled::text
from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
union all
select distinct 'trigger function ' || t.tgfoid::regproc, pg_get_functiondef(t.tgfoid)
from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
union all
select 'enum ' || t.typname, string_agg(e.enumlabel, ', ' order by e.enumsortorder) from pg_type t join pg_enum e on e.enumtypid = t.oid where t.typnamespace = 'public'::regnamespace group by t.typname
union all
select 'sequence ' || s.sequencename, format('%s start %s min %s max %s by %s cache %s cycle %s', data_type, start_value, min_value, max_value, increment_by, cache_size, cycle) from pg_sequences s where s.schemaname = 'public'
order by 1
