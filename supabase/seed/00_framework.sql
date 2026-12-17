create schema if not exists seed;

revoke all on schema seed from public, anon, authenticated;

create table if not exists seed.prng (
  idx int primary key,
  state bigint not null
);

create table if not exists seed.counters (
  group_id int primary key,
  n int not null
);

create table if not exists seed.hooks (
  idx int primary key,
  name text not null,
  day_fn text,
  after_fn text
);

alter table seed.hooks
  alter column day_fn type text,
  alter column after_fn type text;

create table if not exists seed.scope_excluded (
  id uuid primary key
);

alter table seed.prng enable row level security;
alter table seed.counters enable row level security;
alter table seed.hooks enable row level security;
alter table seed.scope_excluded enable row level security;

create or replace function seed.id("group" int, n int)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select format(
    '00000000-0000-4000-8000-%s%s',
    lpad("group"::text, greatest(4, length("group"::text)), '0'),
    lpad(n::text, greatest(8, length(n::text)), '0')
  )::uuid
$$;

create or replace function seed.scope()
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('wrs.seed_scope', true), '')
$$;

create or replace function seed.scoped(id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when seed.scope() is null then scoped.id
    else overlay(scoped.id::text placing seed.scope() from 1 for 8)::uuid
  end
$$;

create or replace function seed.scoped_id("group" int, n int)
returns uuid
language sql
stable
set search_path = ''
as $$
  select seed.scoped(seed.id(scoped_id."group", scoped_id.n))
$$;

create or replace function seed.scoped_phone(phone text)
returns text
language sql
stable
set search_path = ''
as $$
  select case when seed.scope() is null then scoped_phone.phone else scoped_phone.phone || '-' || seed.scope() end
$$;

create or replace function seed.in_scope(id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select seed.scope() is null or not exists (select 1 from seed.scope_excluded as e where e.id = in_scope.id)
$$;

create or replace function seed.id_group(name text)
returns int
language plpgsql
immutable
set search_path = ''
as $$
declare
  group_id int;
begin
  select g.group_id into group_id
  from (
    values
      ('employee', 1),
      ('payPlan', 2),
      ('customer', 3),
      ('product', 4),
      ('consumable', 5),
      ('stockEntry', 6),
      ('containerMovement', 7),
      ('expenseCategory', 8),
      ('price', 9),
      ('containerCount', 10),
      ('drawerSession', 11),
      ('trip', 12),
      ('delivery', 13),
      ('customerOwnership', 14),
      ('walkInSale', 15),
      ('payment', 16),
      ('depositEntry', 17),
      ('expense', 18),
      ('meterReading', 19),
      ('waterReading', 20),
      ('labTest', 21),
      ('maintenanceLog', 22),
      ('loan', 23),
      ('installment', 24),
      ('void', 25),
      ('voidRefund', 26),
      ('shortage', 27),
      ('absence', 28),
      ('payRun', 29),
      ('payLine', 30),
      ('payLineAdjustment', 31),
      ('approvalRequest', 32),
      ('syncConflict', 33),
      ('file', 34),
      ('clientOp', 35)
  ) as g(name, group_id)
  where g.name = id_group.name;

  if group_id is null then
    raise exception 'seed.id_group: unknown group %', id_group.name;
  end if;

  return group_id;
end;
$$;

create or replace function seed.imul(a bigint, b bigint)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select ((a * (b & 65535)) + (((a * (b >> 16)) & 65535) << 16)) & 4294967295
$$;

create or replace function seed.reset_prng()
returns void
language sql
set search_path = ''
as $$
  insert into seed.prng (idx, state)
  select g, g
  from generate_series(0, 15) as g
  on conflict (idx) do update set state = excluded.state
$$;

create or replace function seed.rand(idx int)
returns double precision
language plpgsql
set search_path = ''
as $$
declare
  next_state bigint;
  t bigint;
begin
  select (p.state + 0x6d2b79f5) & 0xffffffff into next_state
  from seed.prng as p
  where p.idx = rand.idx
  for update;

  if not found then
    raise exception 'seed.rand: unknown stream %', rand.idx;
  end if;

  update seed.prng as p set state = next_state where p.idx = rand.idx;

  t := seed.imul(next_state # (next_state >> 15), 1 | next_state);
  t := ((t + seed.imul(t # (t >> 7), 61 | t)) & 0xffffffff) # t;

  return (t # (t >> 14))::double precision / 4294967296;
end;
$$;

create or replace function seed.next_id("group" int)
returns uuid
language sql
set search_path = ''
as $$
  insert into seed.counters as c (group_id, n)
  values (next_id."group", 1)
  on conflict (group_id) do update set n = c.n + 1
  returning seed.scoped_id(c.group_id, c.n)
$$;

create or replace function seed.between(idx int, lo int, hi int)
returns int
language sql
set search_path = ''
as $$
  select between.lo + floor(seed.rand(between.idx) * (between.hi - between.lo + 1))::int
$$;

create or replace function seed.pick(idx int, options anyarray)
returns anyelement
language sql
set search_path = ''
as $$
  select coalesce(
    pick.options[array_lower(pick.options, 1) + floor(seed.rand(pick.idx) * cardinality(pick.options))::int],
    pick.options[array_lower(pick.options, 1)]
  )
$$;

create or replace function seed.clock(minutes int)
returns text
language sql
immutable
set search_path = ''
as $$
  select lpad(v.hours, greatest(2, length(v.hours)), '0') || ':' || lpad(v.mins, greatest(2, length(v.mins)), '0')
  from (
    select floor(clock.minutes::numeric / 60)::int::text as hours, (clock.minutes % 60)::text as mins
  ) as v
$$;

create or replace function seed.run_now()
returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  captured text := nullif(current_setting('wrs.seed_run_now', true), '');
begin
  if captured is null then
    captured := set_config('wrs.seed_run_now', to_jsonb(now()) #>> '{}', true);
  end if;

  return captured::timestamptz;
end;
$$;

create or replace function seed.window(p_days int default null)
returns date[]
language plpgsql
set search_path = ''
as $$
declare
  days int := coalesce(p_days, nullif(current_setting('wrs.seed_days', true), '')::int, 45);
  today date := (seed.run_now() at time zone 'Asia/Manila')::date;
begin
  return array(
    select today - g
    from generate_series(days, 0, -1) as g
    order by g desc
  );
end;
$$;

create or replace function seed.at(day date, hhmm text)
returns timestamptz
language sql
set search_path = ''
as $$
  select least((at.day + at.hhmm::time) at time zone 'Asia/Manila', seed.run_now())
$$;

drop function if exists seed.act(uuid, text, timestamptz);

create function seed.act(actor_id uuid, workspace text, at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', act.actor_id, 'role', 'authenticated')::text, true);
  perform set_config(
    'request.headers',
    case when act.workspace is null then '{}' else jsonb_build_object('x-workspace', act.workspace)::text end,
    true
  );
  perform set_config('wrs.now', to_jsonb(least(act.at, seed.run_now())) #>> '{}', true);
end;
$$;

drop function if exists seed.register_hook(int, text, regprocedure, regprocedure);

create or replace function seed.register_hook(idx int, name text, day_fn text, after_fn text default null)
returns void
language sql
set search_path = ''
as $$
  insert into seed.hooks (idx, name, day_fn, after_fn)
  values (
    register_hook.idx,
    register_hook.name,
    case when register_hook.day_fn is null then null else register_hook.day_fn::regprocedure::text end,
    case when register_hook.after_fn is null then null else register_hook.after_fn::regprocedure::text end
  )
  on conflict (idx) do update set name = excluded.name, day_fn = excluded.day_fn, after_fn = excluded.after_fn
$$;

create or replace function seed.run_history(p_days int default null, p_only int[] default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  dates date[] := seed.window(p_days);
  today date := dates[cardinality(dates)];
  run_day date;
  is_today boolean;
  session_id uuid;
  hook record;
  prior_days text := current_setting('wrs.seed_days', true);
begin
  if p_days is not null then
    perform set_config('wrs.seed_days', p_days::text, true);
  end if;

  perform seed.reset_prng();

  foreach run_day in array dates loop
    is_today := run_day = today;
    session_id := seed.hook_drawer_open(run_day, is_today);

    for hook in
      select h.day_fn
      from seed.hooks as h
      where h.day_fn is not null and (p_only is null or h.idx = any (p_only))
      order by h.idx
    loop
      execute format('select %s($1, $2, $3)', hook.day_fn::regprocedure::oid::regproc) using run_day, is_today, session_id;
    end loop;

    if not is_today then
      perform seed.hook_drawer_close(run_day, session_id);
    end if;
  end loop;

  for hook in
    select h.after_fn
    from seed.hooks as h
    where h.after_fn is not null and (p_only is null or h.idx = any (p_only))
    order by h.idx
  loop
    execute format('select %s($1, $2)', hook.after_fn::regprocedure::oid::regproc) using dates, today;
  end loop;

  perform set_config('wrs.seed_days', coalesce(prior_days, ''), true);
end;
$$;

revoke all on all tables in schema seed from public, anon, authenticated;
revoke all on all functions in schema seed from public, anon, authenticated;
