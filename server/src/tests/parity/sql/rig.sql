create schema parity;
create extension pgrowlocks schema parity;
create extension hstore schema parity;

create table parity.tables (
  name text primary key,
  key_columns text[] not null
);

-- A table without a primary key stops here: its rows could not be told apart.
insert into parity.tables (name, key_columns)
select
  format('%I.%I', n.nspname, c.relname),
  (
    select array_agg(a.attname::text order by k.position)
    from pg_index i
    cross join lateral unnest(i.indkey::int2[]) with ordinality k (attnum, position)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
    where i.indrelid = c.oid and i.indisprimary
  )
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and (n.nspname = 'public' or (n.nspname, c.relname) in (('auth', 'users'), ('storage', 'objects'), ('storage', 'buckets')));

create table parity.log (
  seq bigint generated always as identity primary key,
  transaction_id xid8 not null default pg_current_xact_id(),
  table_name text not null,
  key text not null,
  lock_mode text,
  before text,
  after text
);

create function parity.cells(r anyelement) returns jsonb
language sql stable set search_path = '' as $$
  select parity.hstore_to_jsonb(parity.hstore(r))
$$;

create function parity.key_of(table_name text, cells jsonb) returns text
language sql stable security definer set search_path = '' as $$
  select string_agg(key_of.cells ->> k.name, ',' order by k.position)
  from parity.tables t
  cross join lateral unnest(t.key_columns) with ordinality k (name, position)
  where t.name = key_of.table_name
$$;

create function parity.log_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changed text := format('%I.%I', tg_table_schema, tg_table_name);
  old_key text := case when tg_op <> 'INSERT' then parity.key_of(changed, parity.cells(old)) end;
  new_key text := case when tg_op <> 'DELETE' then parity.key_of(changed, parity.cells(new)) end;
begin
  if old_key = new_key then
    insert into parity.log (table_name, key, before, after) values (changed, old_key, old::text, new::text);

    return null;
  end if;

  if old_key is not null then
    insert into parity.log (table_name, key, before) values (changed, old_key, old::text);
  end if;

  if new_key is not null then
    insert into parity.log (table_name, key, after) values (changed, new_key, new::text);
  end if;

  return null;
end;
$$;

-- pgrowlocks still lists a rolled back savepoint's lock when the row has several lockers, so each holder is checked. A savepoint holder has pid 0.
create function parity.row_locks(table_name text) returns table (key text, mode text)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query execute format(
    $query$
      select parity.key_of(%1$L, parity.cells(t)), regexp_replace(lower(holder.mode), '^for ', '')
      from parity.pgrowlocks(%1$L) l
      join %1$s t on t.ctid = l.locked_row
      cross join lateral unnest(l.xids, l.modes, l.pids) holder (xid, mode, pid)
      where holder.pid in (0, pg_backend_pid()) and pg_xact_status(holder.xid::text::xid8) = 'in progress'
    $query$,
    table_name
  );
end;
$$;

create function parity.log_locks() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  locked text := format('%I.%I', tg_table_schema, tg_table_name);
begin
  insert into parity.log (table_name, key, lock_mode) select locked, l.key, l.mode from parity.row_locks(locked) l;

  return null;
end;
$$;

create function parity.clear() returns void
language sql security definer set search_path = '' as $$
  truncate parity.log
$$;

create function parity.mark() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(max(seq), 0) from parity.log
$$;

create function parity.net_changes(since bigint default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  with net as (
    select table_name, key, (array_agg(before order by seq))[1] as before, (array_agg(after order by seq desc))[1] as after
    from parity.log
    where lock_mode is null and seq > since
    group by table_name, key
  )
  select coalesce(
    jsonb_agg(jsonb_build_object('table', table_name, 'before', before, 'after', after) order by table_name collate "C", key collate "C"),
    '[]'
  )
  from net
  where before is distinct from after
$$;

create function parity.rows_of(table_name text, changes jsonb) returns setof jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return query execute format(
    $query$
      select jsonb_build_object('table', %1$L, 'key', parity.key_of(%1$L, coalesce(cells.after, cells.before)), 'before', cells.before, 'after', cells.after)
      from jsonb_to_recordset($1) c ("table" text, before text, after text)
      cross join lateral (
        select
          case when c.before is not null then parity.cells(c.before::%2$s) end as before,
          case when c.after is not null then parity.cells(c.after::%2$s) end as after
      ) cells
      where c."table" = %1$L
    $query$,
    table_name,
    table_name::regclass
  ) using changes;
end;
$$;

create function parity.to_rows(changes jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r.diff order by r.diff ->> 'table' collate "C", r.diff ->> 'key' collate "C"), '[]')
  from (select distinct change ->> 'table' as name from jsonb_array_elements(changes) change) changed
  cross join lateral parity.rows_of(changed.name, changes) r (diff)
$$;

create function parity.net_rows(since bigint default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select parity.to_rows(parity.net_changes(since))
$$;

create function parity.locks() returns jsonb
language sql stable security definer set search_path = '' as $$
  with entries as (
    select * from parity.log where transaction_id = pg_current_xact_id_if_assigned()
  ),
  written as (
    select table_name, key, min(seq) as seq, (array_agg(before order by seq))[1] is null as is_created
    from entries
    where lock_mode is null
    group by table_name, key
  ),
  touched as materialized (
    select t.name
    from parity.tables t
    where t.name like 'public.%' and exists (
      select from pg_locks l
      where l.locktype = 'relation' and l.pid = pg_backend_pid() and l.relation = t.name::regclass and l.mode in ('RowShareLock', 'RowExclusiveLock')
    )
  ),
  held as (
    select w.table_name, w.key, e.lock_mode as mode
    from written w
    join entries e on e.table_name = w.table_name and e.key = w.key and e.seq < w.seq
    where e.lock_mode is not null and not w.is_created
    union all
    select t.name, l.key, l.mode
    from touched t
    cross join lateral parity.row_locks(t.name) l
    where not exists (select from written w where w.table_name = t.name and w.key = l.key)
  ),
  strongest as (
    select distinct on (h.table_name, h.key) h.table_name, h.key, h.mode
    from held h
    join unnest(array['key share', 'share', 'no key update', 'update']) with ordinality s (mode, strength) using (mode)
    order by h.table_name, h.key, s.strength desc
  ),
  found as (
    select jsonb_build_object('kind', 'row', 'table', table_name, 'key', key, 'mode', mode) as lock
    from strongest
    union all
    select jsonb_build_object('kind', 'advisory', 'key', concat_ws(':', classid, objid, objsubid), 'mode', mode)
    from pg_locks
    where locktype = 'advisory' and pid = pg_backend_pid() and granted
  )
  select coalesce(jsonb_agg(lock order by lock::text collate "C"), '[]') from found
$$;

-- Read after the call is rolled back, so only session locks are left. The copy is private, so any connection that holds one got it from a call.
create function parity.session_locks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(l.key order by l.key collate "C"), '[]')
  from (
    select distinct concat_ws(':', classid, objid, objsubid) as key
    from pg_locks
    where locktype = 'advisory' and granted and database = (select oid from pg_database where datname = current_database())
  ) l
$$;

do $$
declare
  name text;
begin
  for name in select t.name from parity.tables t loop
    execute format('create trigger zz_parity_rows after insert or update or delete on %s for each row execute function parity.log_row()', name);
    execute format('alter table %s enable always trigger zz_parity_rows', name);

    if name like 'public.%' then
      execute format('create trigger zz_parity_locks before update or delete on %s for each statement execute function parity.log_locks()', name);
    end if;
  end loop;
end;
$$;

grant usage on schema parity to public;
grant execute on all functions in schema parity to public;
