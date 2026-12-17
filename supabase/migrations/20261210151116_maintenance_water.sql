create function app.load_maintenance(consumable_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with clock as (
    select
      app.manila_date(date_trunc('milliseconds', app.now())) as today,
      date_trunc('milliseconds', app.now()) as now_ms,
      coalesce(app.latest_meter_reading(app.now()), 0) as meter_liters
  ),
  measured as (
    select
      c.id,
      c.name,
      c.interval_liters,
      c.interval_days,
      c.created_at,
      last_log.at as last_at,
      case when last_log.at is not null then greatest(0, clock.meter_liters - last_log.meter_liters) end as liters_since,
      case when last_log.at is not null then greatest(0, clock.today - app.manila_date(last_log.at)) end as days_since
    from public.consumables c
    cross join clock
    left join lateral (
      select l.at, l.meter_liters
      from public.maintenance_logs l
      where l.consumable_id = c.id and l.at <= clock.now_ms
      order by l.at desc, l.created_at desc, l.id desc
      limit 1
    ) last_log on true
    where c.kind = 'maintenance' and (load_maintenance.consumable_id is null or c.id = load_maintenance.consumable_id)
  ),
  rated as (
    select
      m.*,
      greatest(
        coalesce(m.liters_since::numeric / nullif(m.interval_liters, 0), 0),
        coalesce(m.days_since::numeric / nullif(m.interval_days, 0), 0)
      ) as ratio
    from measured m
  )
  select coalesce(
    jsonb_agg(
      app.camel_keys(jsonb_build_object(
        'consumable_id', r.id,
        'name', r.name,
        'interval_liters', r.interval_liters,
        'interval_days', r.interval_days,
        'last_replaced_at', app.iso(r.last_at),
        'liters_since', r.liters_since,
        'days_since', r.days_since,
        'status', case
          when r.last_at is null or r.ratio >= 1 then 'overdue'
          when r.ratio >= 0.8 then 'due'
          else 'ok'
        end
      ))
      order by r.created_at, r.id
    ),
    '[]'::jsonb
  )
  from rated r
$$;

create function app.log_replacement(consumable_id uuid, at timestamptz, meter_liters integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.actor()).id;
  log_id uuid := gen_random_uuid();
  consumable_kind public.consumable_kind;
begin
  select c.kind into consumable_kind
  from public.consumables c
  where c.id = log_replacement.consumable_id
  for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Consumable not found.', jsonb_build_object('field', 'consumableId'));
  end if;

  if consumable_kind <> 'maintenance' then
    perform app.raise_error(422, 'validation', 'Consumable is not a maintenance item.', jsonb_build_object('field', 'consumableId'));
  end if;

  insert into public.maintenance_logs (id, created_at, consumable_id, at, meter_liters, logged_by)
  values (
    log_id,
    date_trunc('milliseconds', app.now()),
    log_replacement.consumable_id,
    date_trunc('milliseconds', log_replacement.at),
    log_replacement.meter_liters,
    actor_id
  );

  perform app.add_stock_entry(log_replacement.consumable_id, 'maintenance', -1, null, 'maintenance_log', log_id);

  return app.load_maintenance(log_replacement.consumable_id) -> 0;
end;
$$;

create function app.list_maintenance()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  return app.load_maintenance();
end;
$$;

create function app.create_maintenance_log(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  log_consumable_id uuid;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  log_consumable_id := app.require_uuid(body -> 'consumableId', 'consumableId');

  if jsonb_typeof(body -> 'at') is distinct from 'string' or not app.is_iso_datetime(body ->> 'at') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'at'));
  end if;

  if not app.is_json_number(body -> 'meterLiters', 0, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'meterLiters'));
  end if;

  return app.log_replacement(log_consumable_id, (body ->> 'at')::timestamptz, (body ->> 'meterLiters')::numeric::integer);
end;
$$;

create function app.water_reading_json(id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', w.id,
    'tds', w.tds,
    'ph', w.ph,
    'at', app.iso(w.at),
    'is_out_of_range', coalesce(w.tds < (tds_range.value ->> 'min')::numeric or w.tds > (tds_range.value ->> 'max')::numeric, false),
    'logged_by', w.logged_by,
    'logged_by_name', app.full_name(e.first_name, e.last_name),
    'created_at', app.iso(w.created_at),
    'updated_at', app.iso(w.updated_at)
  ))
  from public.water_readings w
  join public.employees e on e.id = w.logged_by
  cross join lateral (select app.value_at('water.tdsRangePpm', w.at) as value) tds_range
  where w.id = water_reading_json.id
$$;

create function app.create_water_reading(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  reading_id uuid := gen_random_uuid();
  now_ms timestamptz := date_trunc('milliseconds', app.now());
begin
  actor_id := (app.require_role('owner', 'cashier', 'washer', 'helper')).id;

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if not app.is_json_number(body -> 'tds', 0, 999999.99) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'tds'));
  end if;

  if jsonb_exists(body, 'ph') and not app.is_json_number(body -> 'ph', 0, 14) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'ph'));
  end if;

  insert into public.water_readings (id, created_at, tds, ph, at, logged_by)
  values (reading_id, now_ms, (body ->> 'tds')::numeric, (body ->> 'ph')::numeric, now_ms, actor_id);

  return app.water_reading_json(reading_id);
end;
$$;

create function app.list_water_readings(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  field text;
  raw text;
  from_start timestamptz;
  to_end timestamptz;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner', 'cashier', 'washer', 'helper');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  foreach field in array array['from', 'to'] loop
    raw := nullif(query ->> field, '');

    if raw is not null and not app.is_iso_date(raw) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  from_start := app.manila_day_start(nullif(query ->> 'from', '')::date);
  to_end := app.manila_day_start(nullif(query ->> 'to', '')::date) + interval '24 hours';

  select count(*) into total
  from public.water_readings w
  where (from_start is null or w.at >= from_start) and (to_end is null or w.at < to_end);

  select jsonb_agg(app.water_reading_json(paged.id) order by paged.at desc, paged.id desc) into items
  from (
    select w.id, w.at
    from public.water_readings w
    where (from_start is null or w.at >= from_start) and (to_end is null or w.at < to_end)
    order by w.at desc, w.id desc
    offset bounds.skip
    limit bounds.page_size
  ) paged;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.lab_test_json(id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with clock as (
    select
      app.manila_today() as today,
      coalesce((app.value_at('labTest.reminderDays', app.now()) #>> '{}')::integer, 0) as reminder_days
  )
  select app.camel_keys(jsonb_build_object(
    'id', l.id,
    'type', l.type,
    'date', l.date,
    'result', l.result,
    'file_id', l.file_id,
    'next_due', l.next_due,
    'due_status', case
      when l.id is distinct from (
        select latest.id
        from public.lab_tests latest
        where latest.type = l.type and latest.date <= clock.today
        order by latest.date desc, latest.created_at desc, latest.id desc
        limit 1
      ) then null
      when l.next_due < clock.today then 'overdue'
      when l.next_due - clock.reminder_days <= clock.today then 'due'
      else 'not_due'
    end,
    'created_by', l.created_by,
    'created_by_name', app.full_name(e.first_name, e.last_name),
    'created_at', app.iso(l.created_at),
    'updated_at', app.iso(l.updated_at)
  ))
  from public.lab_tests l
  join public.employees e on e.id = l.created_by
  cross join clock
  where l.id = lab_test_json.id
$$;

create function app.create_lab_test(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  test_id uuid := gen_random_uuid();
  field record;
  value text;
  fields jsonb := '{}'::jsonb;
begin
  actor_id := (app.require_role('owner')).id;

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  for field in
    select * from (values ('type', 'text'), ('date', 'date'), ('result', 'text'), ('fileId', 'uuid'), ('nextDue', 'date')) as f (name, kind)
  loop
    value := case when jsonb_typeof(body -> field.name) = 'string' then body ->> field.name end;

    if field.kind = 'text' then
      value := app.js_trim(value);
    end if;

    if value is null
      or (field.kind = 'text' and char_length(value) not between 1 and 255)
      or (field.kind = 'date' and not app.is_iso_date(value))
      or (field.kind = 'uuid' and not app.is_uuid(value)) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field.name));
    end if;

    fields := fields || jsonb_build_object(field.name, value);
  end loop;

  if not exists (select 1 from public.files f where f.id = (fields ->> 'fileId')::uuid) then
    perform app.raise_error(422, 'reference.not_found', 'Referenced record not found.', jsonb_build_object('field', 'fileId'));
  end if;

  insert into public.lab_tests (id, created_at, type, date, result, file_id, next_due, created_by)
  values (
    test_id,
    date_trunc('milliseconds', app.now()),
    fields ->> 'type',
    (fields ->> 'date')::date,
    fields ->> 'result',
    (fields ->> 'fileId')::uuid,
    (fields ->> 'nextDue')::date,
    actor_id
  );

  return app.lab_test_json(test_id);
end;
$$;

create function app.list_lab_tests(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  select count(*) into total from public.lab_tests;

  select jsonb_agg(app.lab_test_json(paged.id) order by paged.date desc, paged.created_at desc, paged.id desc) into items
  from (
    select l.id, l.date, l.created_at
    from public.lab_tests l
    order by l.date desc, l.created_at desc, l.id desc
    offset bounds.skip
    limit bounds.page_size
  ) paged;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function api.list_maintenance()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_maintenance()
$$;

create function api.create_maintenance_log(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_maintenance_log(body)
$$;

create function api.list_water_readings(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_water_readings(query)
$$;

create function api.create_water_reading(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_water_reading(body)
$$;

create function api.list_lab_tests(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_lab_tests(query)
$$;

create function api.create_lab_test(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_lab_test(body)
$$;

revoke execute on function app.load_maintenance(uuid) from public, anon, authenticated;
revoke execute on function app.log_replacement(uuid, timestamptz, integer) from public, anon, authenticated;
revoke execute on function app.water_reading_json(uuid) from public, anon, authenticated;
revoke execute on function app.lab_test_json(uuid) from public, anon, authenticated;
revoke execute on function app.list_maintenance() from public, anon;
revoke execute on function app.create_maintenance_log(jsonb) from public, anon;
revoke execute on function app.list_water_readings(jsonb) from public, anon;
revoke execute on function app.create_water_reading(jsonb) from public, anon;
revoke execute on function app.list_lab_tests(jsonb) from public, anon;
revoke execute on function app.create_lab_test(jsonb) from public, anon;
revoke execute on function api.list_maintenance() from public, anon;
revoke execute on function api.create_maintenance_log(jsonb) from public, anon;
revoke execute on function api.list_water_readings(jsonb) from public, anon;
revoke execute on function api.create_water_reading(jsonb) from public, anon;
revoke execute on function api.list_lab_tests(jsonb) from public, anon;
revoke execute on function api.create_lab_test(jsonb) from public, anon;

grant execute on function app.list_maintenance() to authenticated;
grant execute on function app.create_maintenance_log(jsonb) to authenticated;
grant execute on function app.list_water_readings(jsonb) to authenticated;
grant execute on function app.create_water_reading(jsonb) to authenticated;
grant execute on function app.list_lab_tests(jsonb) to authenticated;
grant execute on function app.create_lab_test(jsonb) to authenticated;
grant execute on function api.list_maintenance() to authenticated;
grant execute on function api.create_maintenance_log(jsonb) to authenticated;
grant execute on function api.list_water_readings(jsonb) to authenticated;
grant execute on function api.create_water_reading(jsonb) to authenticated;
grant execute on function api.list_lab_tests(jsonb) to authenticated;
grant execute on function api.create_lab_test(jsonb) to authenticated;
