begin;
create extension if not exists pgtap with schema extensions;

select plan(70);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table mw_people (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null
);

insert into mw_people (label, username)
select p.label, 'Mw_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('owner'), ('cashier'), ('washer'), ('helper'), ('rider')) as p (label);

create temp table mw_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into mw_ids (label)
select l.label
from (
  values
    ('m1'), ('m2'), ('m3'), ('m4'), ('m5'), ('m6'), ('m7'), ('m8'), ('m9'), ('m10'), ('p1'),
    ('f1'), ('r_old'), ('r_none'), ('l1'), ('l2'), ('l4'), ('t1'), ('t2'), ('o1')
) as l (label);

insert into mw_ids (label, id)
values ('l3a', 'f0000000-0000-4000-8000-000000000001'), ('l3b', 'f0000000-0000-4000-8000-000000000002');

create temp table mw_created (
  label text primary key,
  id uuid,
  body jsonb not null
);

create function pg_temp.pid(person_label text)
returns uuid
language sql
stable
as $$
  select p.id from mw_people p where p.label = person_label
$$;

create function pg_temp.mid(fixture_label text)
returns uuid
language sql
stable
as $$
  select coalesce(
    (select i.id from mw_ids i where i.label = fixture_label),
    (select c.id from mw_created c where c.label = fixture_label)
  )
$$;

create function pg_temp.error_of(statement text)
returns jsonb
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  execute statement;
  return jsonb_build_object('state', null::text);
exception
  when others then
    get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
    return case
      when error_state = 'PGRST' then jsonb_build_object(
        'state', error_state,
        'code', error_message::jsonb ->> 'code',
        'message', error_message::jsonb ->> 'message',
        'status', error_detail::jsonb -> 'status',
        'headers', error_detail::jsonb -> 'headers',
        'details', (error_message::jsonb ->> 'details')::jsonb
      )
      else jsonb_build_object('state', error_state)
    end;
end;
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'state', 'PGRST', 'code', 'validation', 'message', 'Some fields are invalid.', 'status', 400, 'headers', '{}'::jsonb,
    'details', jsonb_build_object('field', field)
  )
$$;

create function pg_temp.refused(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('state', 'PGRST', 'code', code, 'message', message, 'status', status, 'headers', '{}'::jsonb, 'details', details)
$$;

create function pg_temp.item(fixture_label text)
returns jsonb
language sql
volatile
as $$
  select x.value from jsonb_array_elements(api.list_maintenance()) x where x.value ->> 'consumableId' = pg_temp.mid(fixture_label)::text
$$;

create function pg_temp.remember(fixture_label text, created jsonb)
returns jsonb
language plpgsql
as $$
begin
  insert into mw_created (label, id, body) values (fixture_label, (created ->> 'id')::uuid, created);

  return created;
end;
$$;

create function pg_temp.now_iso()
returns text
language sql
stable
as $$
  select to_char(now()::timestamptz(3) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create function pg_temp.lab_status(fixture_label text)
returns jsonb
language sql
volatile
as $$
  select x.value -> 'dueStatus'
  from jsonb_array_elements(api.list_lab_tests(jsonb_build_object('pageSize', 100)) -> 'items') x
  where x.value ->> 'id' = pg_temp.mid(fixture_label)::text
$$;

grant select, insert on mw_people, mw_ids, mw_created to authenticated, anon;
grant execute on function
  pg_temp.pid(text), pg_temp.mid(text), pg_temp.error_of(text), pg_temp.invalid(text),
  pg_temp.refused(integer, text, text, jsonb), pg_temp.item(text), pg_temp.remember(text, jsonb), pg_temp.now_iso(), pg_temp.lab_status(text)
to authenticated, anon;

select is(
  (
    select jsonb_object_agg(f.sig, jsonb_build_array(p.prosecdef, p.provolatile, p.proconfig))
    from unnest(array[
      'app.load_maintenance(uuid)', 'app.log_replacement(uuid,timestamptz,integer)', 'app.list_maintenance()', 'app.create_maintenance_log(jsonb)',
      'app.water_reading_json(uuid)', 'app.create_water_reading(jsonb)', 'app.list_water_readings(jsonb)',
      'app.lab_test_json(uuid)', 'app.create_lab_test(jsonb)', 'app.list_lab_tests(jsonb)'
    ]) as f (sig)
    join pg_proc p on p.oid = f.sig::regprocedure
  ),
  jsonb_build_object(
    'app.load_maintenance(uuid)', jsonb_build_array(true, 's', array['search_path=""']),
    'app.log_replacement(uuid,timestamptz,integer)', jsonb_build_array(true, 'v', array['search_path=""']),
    'app.list_maintenance()', jsonb_build_array(true, 's', array['search_path=""']),
    'app.create_maintenance_log(jsonb)', jsonb_build_array(true, 'v', array['search_path=""']),
    'app.water_reading_json(uuid)', jsonb_build_array(true, 's', array['search_path=""']),
    'app.create_water_reading(jsonb)', jsonb_build_array(true, 'v', array['search_path=""']),
    'app.list_water_readings(jsonb)', jsonb_build_array(true, 's', array['search_path=""']),
    'app.lab_test_json(uuid)', jsonb_build_array(true, 's', array['search_path=""']),
    'app.create_lab_test(jsonb)', jsonb_build_array(true, 'v', array['search_path=""']),
    'app.list_lab_tests(jsonb)', jsonb_build_array(true, 's', array['search_path=""'])
  ),
  'every app function is security definer with search_path pinned; reads stable, writes volatile'
);

select is(
  (
    select jsonb_object_agg(f.sig, jsonb_build_array(p.prosecdef, p.provolatile, p.proconfig, pg_get_function_arguments(p.oid)))
    from unnest(array[
      'api.list_maintenance()', 'api.create_maintenance_log(jsonb)', 'api.list_water_readings(jsonb)',
      'api.create_water_reading(jsonb)', 'api.list_lab_tests(jsonb)', 'api.create_lab_test(jsonb)'
    ]) as f (sig)
    join pg_proc p on p.oid = f.sig::regprocedure
  ),
  jsonb_build_object(
    'api.list_maintenance()', jsonb_build_array(false, 's', array['search_path=""'], ''),
    'api.create_maintenance_log(jsonb)', jsonb_build_array(false, 'v', array['search_path=""'], 'body jsonb'),
    'api.list_water_readings(jsonb)', jsonb_build_array(false, 's', array['search_path=""'], 'query jsonb DEFAULT ''{}''::jsonb'),
    'api.create_water_reading(jsonb)', jsonb_build_array(false, 'v', array['search_path=""'], 'body jsonb'),
    'api.list_lab_tests(jsonb)', jsonb_build_array(false, 's', array['search_path=""'], 'query jsonb DEFAULT ''{}''::jsonb'),
    'api.create_lab_test(jsonb)', jsonb_build_array(false, 'v', array['search_path=""'], 'body jsonb')
  ),
  'api wrappers are security invoker, match the app volatility and take the UI argument names (query jsonb default {}, body jsonb)'
);

select is(
  (
    select jsonb_object_agg(f.sig, jsonb_build_array(has_function_privilege('anon', f.sig, 'execute'), has_function_privilege('authenticated', f.sig, 'execute')))
    from unnest(array[
      'app.load_maintenance(uuid)', 'app.log_replacement(uuid,timestamptz,integer)', 'app.water_reading_json(uuid)', 'app.lab_test_json(uuid)',
      'app.list_maintenance()', 'app.create_maintenance_log(jsonb)', 'app.list_water_readings(jsonb)', 'app.create_water_reading(jsonb)',
      'app.list_lab_tests(jsonb)', 'app.create_lab_test(jsonb)',
      'api.list_maintenance()', 'api.create_maintenance_log(jsonb)', 'api.list_water_readings(jsonb)', 'api.create_water_reading(jsonb)',
      'api.list_lab_tests(jsonb)', 'api.create_lab_test(jsonb)'
    ]) as f (sig)
  ),
  jsonb_build_object(
    'app.load_maintenance(uuid)', '[false,false]'::jsonb,
    'app.log_replacement(uuid,timestamptz,integer)', '[false,false]'::jsonb,
    'app.water_reading_json(uuid)', '[false,false]'::jsonb,
    'app.lab_test_json(uuid)', '[false,false]'::jsonb,
    'app.list_maintenance()', '[false,true]'::jsonb,
    'app.create_maintenance_log(jsonb)', '[false,true]'::jsonb,
    'app.list_water_readings(jsonb)', '[false,true]'::jsonb,
    'app.create_water_reading(jsonb)', '[false,true]'::jsonb,
    'app.list_lab_tests(jsonb)', '[false,true]'::jsonb,
    'app.create_lab_test(jsonb)', '[false,true]'::jsonb,
    'api.list_maintenance()', '[false,true]'::jsonb,
    'api.create_maintenance_log(jsonb)', '[false,true]'::jsonb,
    'api.list_water_readings(jsonb)', '[false,true]'::jsonb,
    'api.create_water_reading(jsonb)', '[false,true]'::jsonb,
    'api.list_lab_tests(jsonb)', '[false,true]'::jsonb,
    'api.create_lab_test(jsonb)', '[false,true]'::jsonb
  ),
  'anon executes nothing; authenticated executes the wrappers and the app functions they call, never the internal helpers'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(h.idx, h.name, h.day_fn, h.after_fn) order by h.idx)
    from seed.hooks h
    where h.idx in (5, 6, 8)
  ),
  jsonb_build_array(
    jsonb_build_array(5, 'meter_water', 'seed.hook_meter_water_day(date,boolean,uuid)', null),
    jsonb_build_array(6, 'maintenance', 'seed.hook_maintenance_day(date,boolean,uuid)', null),
    jsonb_build_array(8, 'lab_tests', null, 'seed.hook_lab_tests_after(date[],date)')
  ),
  'hooks 50, 55, 65 register at fixed PRNG indexes 5, 6, 8: 50 and 55 export only day(), 65 only after()'
);

select is(
  (
    select count(*)::int
    from unnest(array[
      'seed.hook_meter_water_day(date,boolean,uuid)', 'seed.hook_maintenance_day(date,boolean,uuid)', 'seed.hook_lab_tests_after(date[],date)'
    ]) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'the three hook functions are executable by neither anon nor authenticated'
);

create temp table mw_pre_water as select w.id from public.water_readings w;
create temp table mw_pre_logs as select l.id from public.maintenance_logs l;
create temp table mw_pre_labs as select l.id from public.lab_tests l;

delete from public.meter_readings m where m.at <= seed.run_now();

select lives_ok(
  $$select seed.run_history(2, array[5, 6])$$,
  'run_history(2, [5, 6]) runs hooks 50 and 55 on window indexes 0..2 (live meter readings up to run time are removed first: meter.below_last compares against the latest reading)'
);

create temp view mw_seed_water as
select w.* from public.water_readings w where w.id not in (select p.id from mw_pre_water p);

create temp view mw_seed_logs as
select l.* from public.maintenance_logs l where l.id not in (select p.id from mw_pre_logs p);

select is(
  (
    select jsonb_agg(jsonb_build_array((seed.window(2))[3] - app.manila_date(w.at), w.tds, w.ph, w.logged_by) order by w.at, w.tds)
    from mw_seed_water w
  ),
  jsonb_build_array(
    jsonb_build_array(2, 6, 7.3, seed.scoped_id(1, 2)),
    jsonb_build_array(2, 3, 7.1, seed.scoped_id(1, 2)),
    jsonb_build_array(1, 2, 7.1, seed.scoped_id(1, 2)),
    jsonb_build_array(1, 7, 7.0, seed.scoped_id(1, 2)),
    jsonb_build_array(0, 8, 6.7, seed.scoped_id(1, 2)),
    jsonb_build_array(0, 14, 7.3, seed.scoped_id(1, 2))
  ),
  'hook 50 with mulberry32(5): idx 0 08:30 tds 2 + floor(0.6898 * 7) = 6, ph (65 + floor(0.7727 * 11)) / 10 = 7.3; 15:30 tds 2 + floor(0.2198 * 7) = 3, ph 7.1 (0.6232); idx 1 tds 2 (0.0851) ph 7.1 (0.5922), tds 7 (0.7201) ph 7.0 (0.4581); idx 2 (last) 08:30 tds 8 (0.9056) ph 6.7 (0.2294), 15:30 OUT_OF_RANGE_TDS 14 with no tds draw, ph 7.3 (0.7799); all logged by SEED_ACTOR.cashier'
);

select is(
  (
    select jsonb_agg((app.water_reading_json(w.id) ->> 'isOutOfRange')::boolean order by w.at, w.tds)
    from mw_seed_water w
  ),
  '[false, false, false, false, false, true]'::jsonb,
  'under the reference range {min 0, max 10} only the forced 14 ppm reading is out of range'
);

select is(
  (
    select jsonb_agg(jsonb_build_array((seed.window(2))[3] - app.manila_date(m.at), m.liters, m.logged_by) order by m.at, m.liters)
    from public.meter_readings m
    where m.at <= seed.run_now()
  ),
  jsonb_build_array(
    jsonb_build_array(2, 101000, seed.scoped_id(1, 2)),
    jsonb_build_array(1, 102000, seed.scoped_id(1, 2)),
    jsonb_build_array(0, 103000, seed.scoped_id(1, 2))
  ),
  'hook 50 logs METER_START + LITERS_PER_DAY * (index + 1) at 18:00: 100000 + 1000 * 1 = 101000, 102000, 103000'
);

select is(
  (
    select jsonb_agg(jsonb_build_array((seed.window(2))[3] - app.manila_date(l.at), l.consumable_id, l.meter_liters, l.logged_by) order by l.at, l.meter_liters)
    from mw_seed_logs l
  ),
  jsonb_build_array(
    jsonb_build_array(2, seed.id(5, 6), 101000, seed.scoped_id(1, 1)),
    jsonb_build_array(1, seed.id(5, 5), 102000, seed.scoped_id(1, 1)),
    jsonb_build_array(0, seed.id(5, 3), 103000, seed.scoped_id(1, 1))
  ),
  'hook 55 REPLACEMENT_DAYS: idx 0 UV lamp, idx 1 RO membrane, idx 2 sediment filter, each at 18:30 by SEED_ACTOR.owner with meterLiters = latestMeterReading() = that day''s 18:00 reading'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(s.consumable_id, s.kind, s.qty, s.ref_type, s.created_by) order by l.at)
    from mw_seed_logs l
    join public.stock_entries s on s.ref_id = l.id
  ),
  jsonb_build_array(
    jsonb_build_array(seed.id(5, 6), 'maintenance', -1, 'maintenance_log', seed.scoped_id(1, 1)),
    jsonb_build_array(seed.id(5, 5), 'maintenance', -1, 'maintenance_log', seed.scoped_id(1, 1)),
    jsonb_build_array(seed.id(5, 3), 'maintenance', -1, 'maintenance_log', seed.scoped_id(1, 1))
  ),
  'every seeded replacement books one maintenance stock entry of qty -1 referencing its log'
);

select ok(
  (
    select bool_and(app.water_reading_json(w.id)::text not like '%+00:00%') from mw_seed_water w
  )
  and (select app.load_maintenance()::text not like '%+00:00%'),
  'seeded water readings and the maintenance list render with no +00:00 timestamps'
);

insert into storage.objects (bucket_id, name, metadata)
select 'files', seed.scoped_id(34, n)::text, '{"mimetype":"application/pdf","size":193}'::jsonb
from generate_series(1, 2) as n
where not exists (select 1 from storage.objects o where o.bucket_id = 'files' and o.name = seed.scoped_id(34, n)::text);

select lives_ok(
  $$select seed.hook_lab_tests_after(array[current_date - 1, current_date], current_date)$$,
  'hook 65 after() on a 2-day run: dates[2] and dates[30] are absent, so both tests are skipped (TS: if (!date) continue)'
);

select is(
  (select count(*)::int from public.lab_tests l where l.id not in (select p.id from mw_pre_labs p)),
  0,
  'the skipped run creates no lab test'
);

select lives_ok(
  $$select seed.hook_lab_tests_after(seed.window(45), (seed.window(45))[46])$$,
  'hook 65 after() on the 45-day window creates both lab tests (run_history calls after hooks with the same arguments)'
);

select set_config('wrs.now', '', true);

select is(
  (
    select jsonb_agg(
      jsonb_build_array(l.type, (seed.window(45))[46] - l.date, l.result, l.next_due - (seed.window(45))[46], l.file_id, f.original_name, f.uploaded_by, l.created_by, app.iso(l.created_at) = app.iso(seed.at(l.date, '10:00')))
      order by l.date
    )
    from public.lab_tests l
    join public.files f on f.id = l.file_id
    where l.id not in (select p.id from mw_pre_labs p)
  ),
  jsonb_build_array(
    jsonb_build_array('Bacteriological (coliform)', 43, 'Negative, safe to drink', 5, seed.scoped_id(34, 1), 'Bacteriological (coliform).pdf', seed.scoped_id(1, 1), seed.scoped_id(1, 1), true),
    jsonb_build_array('Physical-chemical', 15, 'Within standards', 60, seed.scoped_id(34, 2), 'Physical-chemical.pdf', seed.scoped_id(1, 1), seed.scoped_id(1, 1), true)
  ),
  'hook 65: dates[2] = today - 43 and dates[30] = today - 15 at 10:00 by SEED_ACTOR.owner, nextDue addDays(today, 5) and addDays(today, 60), files seed.scoped_id(34, 1..2) named <type>.pdf'
);

select ok(
  (
    select bool_and(app.lab_test_json(l.id)::text not like '%+00:00%')
    from public.lab_tests l
    where l.id not in (select p.id from mw_pre_labs p)
  ),
  'seeded lab tests render with no +00:00 timestamps'
);

do $$
declare
  person record;
begin
  for person in select p.id, p.username, p.label from mw_people p loop
    perform app.auth_user_create(person.id, person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select p.id, p.username, date '2026-01-05', initcap(p.label), 'Mw'
from mw_people p;

insert into public.employee_roles (employee_id, role)
select p.id, p.label::public.role
from mw_people p;

select set_config('mw.sfx', substr(md5(random()::text), 1, 8), true);

insert into public.settings (key, value, effective_from)
values
  ('water.tdsRangePpm', '{"min":2,"max":9}', '2099-03-02T00:00:00Z'),
  ('water.tdsRangePpm', '{"min":3,"max":6}', '2099-03-04T00:00:00Z'),
  ('labTest.reminderDays', '5', '2099-03-01T00:00:00Z');

insert into public.meter_readings (id, created_at, liters, at, logged_by)
values (gen_random_uuid(), '2099-03-04T05:06:07.123Z', 500000, '2099-03-04T05:06:07.123Z', pg_temp.pid('owner'));

insert into public.consumables (id, created_at, name, unit, kind, interval_liters, interval_days)
select pg_temp.mid(c.label), timestamptz '2099-01-01T00:00:00Z' + c.n * interval '1 minute', 'MW ' || c.label, 'pc', c.kind::public.consumable_kind, c.liters, c.days
from (
  values
    ('m1', 1, 'maintenance', 10000, null),
    ('m2', 2, 'maintenance', 10000, null),
    ('m3', 3, 'maintenance', 10000, null),
    ('m4', 4, 'maintenance', null, 9),
    ('m5', 5, 'maintenance', 50000, 30),
    ('m6', 6, 'maintenance', 100000, null),
    ('m7', 7, 'maintenance', 1000, null),
    ('m8', 8, 'maintenance', 10000, 2),
    ('m9', 9, 'maintenance', 1000, null),
    ('m10', 10, 'maintenance', 1000, null),
    ('p1', 11, 'per_unit', null, null)
) as c (label, n, kind, liters, days);

insert into public.maintenance_logs (id, created_at, consumable_id, at, meter_liters, logged_by)
select gen_random_uuid(), l.created_at::timestamptz, pg_temp.mid(l.label), l.at::timestamptz, l.meter_liters, pg_temp.pid('owner')
from (
  values
    ('m1', '2099-03-01T00:00:00Z', '2099-03-01T00:00:00Z', 495000),
    ('m2', '2099-03-01T00:00:00Z', '2099-03-01T00:00:00Z', 492000),
    ('m3', '2099-03-01T00:00:00Z', '2099-03-01T00:00:00Z', 490000),
    ('m4', '2099-02-23T16:00:00Z', '2099-02-23T16:00:00Z', 499999),
    ('m6', '2099-03-03T00:00:00Z', '2099-03-03T00:00:00Z', 499000),
    ('m6', '2099-03-03T00:00:00Z', '2099-03-10T00:00:00Z', 500000),
    ('m7', '2099-03-04T00:00:00Z', '2099-03-04T00:00:00Z', 600000),
    ('m8', '2099-03-01T00:00:00Z', '2099-03-01T00:00:00Z', 499000),
    ('m9', '2099-03-02T01:00:00Z', '2099-03-02T00:00:00Z', 400000),
    ('m9', '2099-03-02T02:00:00Z', '2099-03-02T00:00:00Z', 499500),
    ('m10', '2099-03-04T05:06:07.123Z', '2099-03-04T05:06:07.123Z', 500000)
) as l (label, created_at, at, meter_liters);

insert into public.files (id, original_name, mime, size, uploaded_by)
values (pg_temp.mid('f1'), 'report.pdf', 'application/pdf', 193, pg_temp.pid('owner'));

insert into public.water_readings (id, created_at, tds, ph, at, logged_by)
select pg_temp.mid(w.label), w.at::timestamptz, w.tds, null, w.at::timestamptz, pg_temp.pid('cashier')
from (
  values
    ('r_old', '2099-03-03T00:00:00Z', 8),
    ('r_none', '1990-06-15T00:00:00Z', 999),
    ('l1', '2099-03-02T15:59:59.999Z', 4),
    ('l2', '2099-03-02T16:00:00Z', 4),
    ('l3a', '2099-03-03T15:59:59.999Z', 4),
    ('l3b', '2099-03-03T15:59:59.999Z', 4),
    ('l4', '2099-03-03T16:00:00Z', 4)
) as w (label, at, tds);

insert into public.lab_tests (id, created_at, type, date, result, next_due, created_by, file_id)
select pg_temp.mid(t.label), t.created_at::timestamptz, t.type || ' ' || current_setting('mw.sfx'), t.date::date, 'ok', t.next_due::date, pg_temp.pid('owner'), pg_temp.mid('f1')
from (
  values
    ('t1', '2099-03-01T01:00:00Z', 'Tie', '2099-03-01', '2099-03-20'),
    ('t2', '2099-03-01T02:00:00Z', 'Tie', '2099-03-01', '2099-03-20')
) as t (label, created_at, type, date, next_due);

select set_config('wrs.now', '2099-03-04T05:06:07.123Z', true);

select pg_temp.as_anon();

select is(
  pg_temp.error_of('select api.list_maintenance()'),
  '{"state":"42501"}'::jsonb,
  'anon calling api.list_maintenance -> 42501 (no execute grant)'
);

select pg_temp.as_employee(pg_temp.pid('owner'), 'owner');

select is(
  pg_temp.item('m1'),
  jsonb_build_object(
    'consumableId', pg_temp.mid('m1'), 'name', 'MW m1', 'intervalLiters', 10000, 'intervalDays', null,
    'lastReplacedAt', '2099-03-01T00:00:00.000Z', 'litersSince', 5000, 'daysSince', 3, 'status', 'ok'
  ),
  'liters ratio: meter 500000 - 495000 = 5000 / 10000 = 0.5 < 0.8 -> ok; days 2099-03-04 - 2099-03-01 (Manila) = 3, intervalDays null -> ratio 0'
);

select is(
  pg_temp.item('m2') -> 'status',
  '"due"'::jsonb,
  'DUE_RATIO boundary: 500000 - 492000 = 8000 / 10000 = 0.8 >= 0.8 -> due'
);

select is(
  pg_temp.item('m3') -> 'status',
  '"overdue"'::jsonb,
  'overdue boundary: 500000 - 490000 = 10000 / 10000 = 1 >= 1 -> overdue'
);

select is(
  pg_temp.item('m4') - 'consumableId' - 'name',
  jsonb_build_object(
    'intervalLiters', null, 'intervalDays', 9, 'lastReplacedAt', '2099-02-23T16:00:00.000Z',
    'litersSince', 1, 'daysSince', 8, 'status', 'due'
  ),
  'Manila day bucketing: a log at 2099-02-23T16:00Z is Manila 2099-02-24, so daysSince = 8 (Feb 2099 has 28 days) and 8 / 9 = 0.89 -> due (UTC bucketing would give 9 / 9 -> overdue)'
);

select is(
  pg_temp.item('m5') - 'consumableId' - 'name',
  jsonb_build_object(
    'intervalLiters', 50000, 'intervalDays', 30, 'lastReplacedAt', null,
    'litersSince', null, 'daysSince', null, 'status', 'overdue'
  ),
  'never replaced: lastReplacedAt, litersSince and daysSince are null and status is overdue'
);

select is(
  pg_temp.item('m6') - 'consumableId' - 'name',
  jsonb_build_object(
    'intervalLiters', 100000, 'intervalDays', null, 'lastReplacedAt', '2099-03-03T00:00:00.000Z',
    'litersSince', 1000, 'daysSince', 1, 'status', 'ok'
  ),
  'a log dated after now (2099-03-10) is ignored (at <= ctx.now): last is 2099-03-03, 1000 / 100000 = 0.01 -> ok'
);

select is(
  pg_temp.item('m7') -> 'litersSince',
  '0'::jsonb,
  'Math.max(0, ...): a log meter of 600000 above the current 500000 clamps litersSince to 0'
);

select is(
  pg_temp.item('m8') -> 'status',
  '"overdue"'::jsonb,
  'status uses the larger ratio: liters 1000 / 10000 = 0.1, days 3 / 2 = 1.5 -> overdue'
);

select is(
  pg_temp.item('m9') -> 'litersSince',
  '500'::jsonb,
  'two logs at the same at: the later createdAt wins (at desc, createdAt desc) -> 500000 - 499500 = 500'
);

select is(
  pg_temp.item('m10') - 'consumableId' - 'name' - 'intervalLiters' - 'intervalDays',
  jsonb_build_object('lastReplacedAt', '2099-03-04T05:06:07.123Z', 'litersSince', 0, 'daysSince', 0, 'status', 'ok'),
  'a log exactly at now is included (at <= ctx.now)'
);

select is(
  (
    select jsonb_agg(x.value ->> 'consumableId' order by x.ordinality)
    from jsonb_array_elements(api.list_maintenance()) with ordinality x
    where x.value ->> 'consumableId' in (select i.id::text from mw_ids i where i.label ~ '^(m|p)')
  ),
  (select jsonb_agg(pg_temp.mid(l) order by n) from unnest(array['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10']) with ordinality as u (l, n)),
  'items come in consumable createdAt order and the per_unit consumable is not listed'
);

select is(
  (select jsonb_array_length(api.list_maintenance())),
  (select count(*)::int from public.consumables c where c.kind = 'maintenance'),
  'the list has one item per maintenance consumable'
);

select is(
  pg_temp.error_of(format($$select pg_temp.remember('log', api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T05:00:00.123999Z', 'meterLiters', 499000)))$$, pg_temp.mid('m5'))),
  '{"state":null}'::jsonb,
  'owner logs a replacement of m5'
);

select is(
  pg_temp.item('m5') - 'consumableId' - 'name',
  jsonb_build_object(
    'intervalLiters', 50000, 'intervalDays', 30, 'lastReplacedAt', '2099-03-04T05:00:00.123Z',
    'litersSince', 1000, 'daysSince', 0, 'status', 'ok'
  ),
  'after the log: at cut to whole ms like new Date(at) (.123999 -> .123), 500000 - 499000 = 1000 / 50000 = 0.02 -> ok'
);

select pg_temp.remember('log2', api.create_maintenance_log(jsonb_build_object('consumableId', pg_temp.mid('m5'), 'at', '2099-03-04T05:01:00Z', 'meterLiters', 500000)));

select is(
  (select c.body from mw_created c where c.label = 'log2'),
  pg_temp.item('m5'),
  'create_maintenance_log returns the reloaded item, the same object the list shows (now lastReplacedAt 05:01, litersSince 0)'
);

select pg_temp.as_postgres();

select is(
  (
    select jsonb_agg(jsonb_build_array(l.meter_liters, l.logged_by, app.iso(l.created_at), s.kind, s.qty, s.ref_type, s.created_by) order by l.meter_liters)
    from public.maintenance_logs l
    join public.stock_entries s on s.ref_id = l.id
    where l.consumable_id = pg_temp.mid('m5')
  ),
  jsonb_build_array(
    jsonb_build_array(499000, pg_temp.pid('owner'), '2099-03-04T05:06:07.123Z', 'maintenance', -1, 'maintenance_log', pg_temp.pid('owner')),
    jsonb_build_array(500000, pg_temp.pid('owner'), '2099-03-04T05:06:07.123Z', 'maintenance', -1, 'maintenance_log', pg_temp.pid('owner'))
  ),
  'each log stores loggedBy = actor and createdAt = now, and books addStockEntry(kind maintenance, qty -1, refType maintenance_log, refId = log id)'
);

select pg_temp.as_employee(pg_temp.pid('owner'), 'owner');

select is(
  pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T05:00:00Z', 'meterLiters', 1))$$, gen_random_uuid())),
  pg_temp.refused(422, 'reference.not_found', 'Consumable not found.', '{"field":"consumableId"}'),
  'unknown consumable -> 422 reference.not_found'
);

select is(
  pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T05:00:00Z', 'meterLiters', 1))$$, pg_temp.mid('p1'))),
  pg_temp.refused(422, 'validation', 'Consumable is not a maintenance item.', '{"field":"consumableId"}'),
  'a per_unit consumable -> 422 validation, not a maintenance item'
);

select is(
  (select count(*)::int from public.maintenance_logs l where l.consumable_id = pg_temp.mid('p1')),
  0,
  'the refused log left no row behind'
);

select is(
  jsonb_build_array(
    pg_temp.error_of($$select api.create_maintenance_log('[]')$$),
    pg_temp.error_of($$select api.create_maintenance_log('{"consumableId":"nope","at":"2099-03-04T05:00:00Z","meterLiters":1}')$$),
    pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T13:00:00+08:00', 'meterLiters', 1))$$, pg_temp.mid('m1'))),
    pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04', 'meterLiters', 1))$$, pg_temp.mid('m1'))),
    pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T05:00:00Z', 'meterLiters', -1))$$, pg_temp.mid('m1'))),
    pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T05:00:00Z', 'meterLiters', 1.5))$$, pg_temp.mid('m1'))),
    pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T05:00:00Z', 'meterLiters', '5'))$$, pg_temp.mid('m1')))
  ),
  jsonb_build_array(
    pg_temp.invalid('body'), pg_temp.invalid('consumableId'), pg_temp.invalid('at'), pg_temp.invalid('at'),
    pg_temp.invalid('meterLiters'), pg_temp.invalid('meterLiters'), pg_temp.invalid('meterLiters')
  ),
  'maintenanceLogBodySchema: body object, consumableId uuid, at ISO datetime with Z (no offset, no bare date), meterLiters int >= 0 as a JSON number -> 400 validation per field'
);

select pg_temp.as_employee(pg_temp.pid('cashier'), 'cashier');

select is(
  jsonb_build_array(
    pg_temp.error_of('select api.list_maintenance()'),
    pg_temp.error_of(format($$select api.create_maintenance_log(jsonb_build_object('consumableId', %L, 'at', '2099-03-04T05:00:00Z', 'meterLiters', 1))$$, pg_temp.mid('m1')))
  ),
  jsonb_build_array(
    pg_temp.refused(403, 'auth.role_forbidden', 'Your role can''t do this.'),
    pg_temp.refused(403, 'auth.role_forbidden', 'Your role can''t do this.')
  ),
  'maintenance routes are owner only: cashier -> 403 auth.role_forbidden'
);

select pg_temp.as_employee(pg_temp.pid('cashier'), 'owner');

select is(
  pg_temp.error_of('select api.list_maintenance()'),
  pg_temp.refused(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'cashier claiming the owner role -> 403 auth.role_not_held'
);

select pg_temp.as_employee(pg_temp.pid('cashier'), 'cashier');

select is(
  pg_temp.remember('w1', api.create_water_reading('{"tds":5.5,"ph":7.2}')) - 'id',
  jsonb_build_object(
    'tds', 5.5, 'ph', 7.2, 'at', '2099-03-04T05:06:07.123Z', 'isOutOfRange', false,
    'loggedBy', pg_temp.pid('cashier'), 'loggedByName', 'Cashier Mw',
    'createdAt', '2099-03-04T05:06:07.123Z', 'updatedAt', pg_temp.now_iso()
  ),
  'cashier logs a reading at now: range in effect at 2099-03-04T05:06Z is {min 3, max 6}, 3 <= 5.5 <= 6 -> in range'
);

select is(
  jsonb_build_array(
    api.create_water_reading('{"tds":6,"ph":14}') -> 'isOutOfRange',
    api.create_water_reading('{"tds":6.01}') -> 'isOutOfRange',
    api.create_water_reading('{"tds":3}') -> 'isOutOfRange',
    api.create_water_reading('{"tds":2.99}') -> 'isOutOfRange'
  ),
  '[false, true, false, true]'::jsonb,
  'range bounds are inclusive: 6 = max in range, 6.01 > max out, 3 = min in range, 2.99 < min out'
);

select is(
  api.create_water_reading('{"tds":4}') -> 'ph',
  'null'::jsonb,
  'ph omitted -> stored and returned as null (ph ?? null)'
);

select pg_temp.as_postgres();

select is(
  jsonb_build_array(
    app.water_reading_json(pg_temp.mid('r_old')) -> 'isOutOfRange',
    app.water_reading_json(pg_temp.mid('r_none')) -> 'isOutOfRange'
  ),
  '[false, false]'::jsonb,
  'the range is resolved at the reading''s at: tds 8 at 2099-03-03 uses {min 2, max 9} -> in range (the current {3, 6} would flag it); tds 999 in 1990 has no range -> false'
);

select pg_temp.as_employee(pg_temp.pid('washer'), 'washer');
select pg_temp.remember('w_washer', api.create_water_reading('{"tds":4}'));
select pg_temp.as_employee(pg_temp.pid('helper'), 'helper');
select pg_temp.remember('w_helper', api.create_water_reading('{"tds":4}'));
select pg_temp.as_employee(pg_temp.pid('owner'), 'owner');
select pg_temp.remember('w_owner', api.create_water_reading('{"tds":4}'));
select pg_temp.as_postgres();

select is(
  (
    select jsonb_agg(w.logged_by order by array_position(array['w_washer', 'w_helper', 'w_owner'], c.label))
    from mw_created c
    join public.water_readings w on w.id = c.id
    where c.label in ('w_washer', 'w_helper', 'w_owner')
  ),
  jsonb_build_array(pg_temp.pid('washer'), pg_temp.pid('helper'), pg_temp.pid('owner')),
  'washer, helper and owner may log readings too (readingRoles = owner, cashier, washer, helper)'
);

select pg_temp.as_employee(pg_temp.pid('cashier'), 'cashier');

select is(
  jsonb_build_array(
    pg_temp.error_of($$select api.create_water_reading('[]')$$),
    pg_temp.error_of($$select api.create_water_reading('{}')$$),
    pg_temp.error_of($$select api.create_water_reading('{"tds":-0.01}')$$),
    pg_temp.error_of($$select api.create_water_reading('{"tds":"5"}')$$),
    pg_temp.error_of($$select api.create_water_reading('{"tds":1000000}')$$),
    pg_temp.error_of($$select api.create_water_reading('{"tds":5,"ph":null}')$$),
    pg_temp.error_of($$select api.create_water_reading('{"tds":5,"ph":14.01}')$$),
    pg_temp.error_of($$select api.create_water_reading('{"tds":5,"ph":-1}')$$)
  ),
  jsonb_build_array(
    pg_temp.invalid('body'), pg_temp.invalid('tds'), pg_temp.invalid('tds'), pg_temp.invalid('tds'), pg_temp.invalid('tds'),
    pg_temp.invalid('ph'), pg_temp.invalid('ph'), pg_temp.invalid('ph')
  ),
  'waterReadingBodySchema: tds number >= 0 (capped at numeric(8,2) max 999999.99), ph optional number 0..14 (null is not optional) -> 400 validation'
);

select pg_temp.as_employee(pg_temp.pid('rider'), 'rider');

select is(
  jsonb_build_array(
    pg_temp.error_of($$select api.create_water_reading('{"tds":5}')$$),
    pg_temp.error_of($$select api.list_water_readings()$$)
  ),
  jsonb_build_array(
    pg_temp.refused(403, 'auth.role_forbidden', 'Your role can''t do this.'),
    pg_temp.refused(403, 'auth.role_forbidden', 'Your role can''t do this.')
  ),
  'rider is not in readingRoles -> 403 auth.role_forbidden on both water-reading routes'
);

select pg_temp.as_employee(pg_temp.pid('cashier'), 'owner');

select is(
  pg_temp.error_of($$select api.create_water_reading('{"tds":5}')$$),
  pg_temp.refused(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'cashier claiming owner on create_water_reading -> 403 auth.role_not_held'
);

select pg_temp.as_employee(pg_temp.pid('helper'), 'helper');

select is(
  (
    select jsonb_agg(x.value ->> 'id' order by x.ordinality)
    from jsonb_array_elements(api.list_water_readings('{"from":"2099-03-03","to":"2099-03-03"}') -> 'items') with ordinality x
  ),
  jsonb_build_array(pg_temp.mid('l3b'), pg_temp.mid('l3a'), pg_temp.mid('r_old'), pg_temp.mid('l2')),
  'from = to = 2099-03-03 covers Manila [2099-03-02T16:00Z, 2099-03-03T16:00Z): l2 at the start is in, l1 a ms before and l4 at the end are out; at desc, then id desc (…02 before …01)'
);

select is(
  api.list_water_readings('{"from":"2099-03-03","to":"2099-03-03"}') -> 'items' -> 0,
  jsonb_build_object(
    'id', pg_temp.mid('l3b'), 'tds', 4, 'ph', null, 'at', '2099-03-03T15:59:59.999Z', 'isOutOfRange', false,
    'loggedBy', pg_temp.pid('cashier'), 'loggedByName', 'Cashier Mw',
    'createdAt', '2099-03-03T15:59:59.999Z', 'updatedAt', pg_temp.now_iso()
  ),
  'list items carry the full wire shape; range at 2099-03-03T15:59Z is {2, 9} -> 4 in range'
);

select is(
  jsonb_build_array(
    (
      select jsonb_build_object('ids', jsonb_agg(x.value ->> 'id' order by x.ordinality), 'meta', (array_agg(page.body - 'items'))[1])
      from (select api.list_water_readings('{"from":"2099-03-03","to":"2099-03-03","page":2,"pageSize":2}') as body) page
      cross join lateral jsonb_array_elements(page.body -> 'items') with ordinality x
    ),
    api.list_water_readings('{"from":"2099-03-03","to":"2099-03-03","page":"3","pageSize":"2"}') - 'items',
    api.list_water_readings('{"from":"2099-03-02","to":"2099-03-02","page":"","pageSize":"","q":"  "}') - 'items'
  ),
  jsonb_build_array(
    jsonb_build_object('ids', jsonb_build_array(pg_temp.mid('r_old'), pg_temp.mid('l2')), 'meta', jsonb_build_object('total', 4, 'page', 2, 'pageSize', 2)),
    jsonb_build_object('total', 4, 'page', 3, 'pageSize', 2),
    jsonb_build_object('total', 1, 'page', 1, 'pageSize', 25)
  ),
  'paging: page 2 of size 2 = items 3..4 of 4; page numbers as strings coerce; an empty string means absent (page 1, pageSize 25); Manila 2099-03-02 holds only l1'
);

select is(
  (api.list_water_readings('{"from":"2099-03-03","to":"2099-03-03","page":3,"pageSize":2}') -> 'items'),
  '[]'::jsonb,
  'a page past the end returns an empty items array'
);

select is(
  jsonb_build_array(
    pg_temp.error_of($$select api.list_water_readings('{"page":0}')$$),
    pg_temp.error_of($$select api.list_water_readings('{"pageSize":101}')$$),
    pg_temp.error_of($$select api.list_water_readings('{"pageSize":"abc"}')$$),
    pg_temp.error_of(format($$select api.list_water_readings(jsonb_build_object('q', %L))$$, repeat('x', 101))),
    pg_temp.error_of($$select api.list_water_readings('{"from":"2099-02-29"}')$$),
    pg_temp.error_of($$select api.list_water_readings('{"to":"03/03/2099"}')$$)
  ),
  jsonb_build_array(
    pg_temp.invalid('page'), pg_temp.invalid('pageSize'), pg_temp.invalid('pageSize'), pg_temp.invalid('q'),
    pg_temp.invalid('from'), pg_temp.invalid('to')
  ),
  'waterReadingListQuerySchema: page >= 1, pageSize 1..100, q <= 100 after trim, from/to ISO dates (2099 is not a leap year) -> 400 validation'
);

select pg_temp.as_employee(pg_temp.pid('owner'), 'owner');

select set_config('wrs.now', '2099-03-04T05:06:07.123Z', true);

select is(
  pg_temp.remember('c1', api.create_lab_test(jsonb_build_object(
    'type', '  Coliform ' || current_setting('mw.sfx') || '  ', 'date', '2099-03-01', 'result', '  Negative  ', 'fileId', pg_temp.mid('f1'), 'nextDue', '2099-03-09'
  ))) - 'id',
  jsonb_build_object(
    'type', 'Coliform ' || current_setting('mw.sfx'), 'date', '2099-03-01', 'result', 'Negative', 'fileId', pg_temp.mid('f1'),
    'nextDue', '2099-03-09', 'dueStatus', 'due', 'createdBy', pg_temp.pid('owner'), 'createdByName', 'Owner Mw',
    'createdAt', '2099-03-04T05:06:07.123Z', 'updatedAt', pg_temp.now_iso()
  ),
  'owner creates a lab test: type and result trimmed; latest of its type; reminderDays 5 -> 2099-03-09 - 5 = 2099-03-04 <= today -> due (boundary)'
);

select set_config('wrs.now', '2099-03-04T05:06:08Z', true);

select is(
  pg_temp.remember('c2', api.create_lab_test(jsonb_build_object(
    'type', 'Chem ' || current_setting('mw.sfx'), 'date', '2099-02-28', 'result', 'Within', 'fileId', pg_temp.mid('f1'), 'nextDue', '2099-03-10'
  ))) -> 'dueStatus',
  '"not_due"'::jsonb,
  'nextDue 2099-03-10 - 5 = 2099-03-05 > today 2099-03-04 -> not_due'
);

select set_config('wrs.now', '2099-03-04T05:06:09Z', true);

select is(
  pg_temp.remember('c3', api.create_lab_test(jsonb_build_object(
    'type', 'Metals ' || current_setting('mw.sfx'), 'date', '2099-02-20', 'result', 'High', 'fileId', pg_temp.mid('f1'), 'nextDue', '2099-03-03'
  ))) -> 'dueStatus',
  '"overdue"'::jsonb,
  'nextDue 2099-03-03 < today 2099-03-04 -> overdue'
);

select set_config('wrs.now', '2099-03-04T05:06:10Z', true);

select is(
  pg_temp.remember('c4', api.create_lab_test(jsonb_build_object(
    'type', 'Nitrate ' || current_setting('mw.sfx'), 'date', '2099-02-21', 'result', 'Low', 'fileId', pg_temp.mid('f1'), 'nextDue', '2099-03-04'
  ))) -> 'dueStatus',
  '"due"'::jsonb,
  'nextDue = today is not overdue (due < today is false) -> due'
);

select set_config('wrs.now', '2099-03-04T05:06:11Z', true);

select is(
  pg_temp.remember('c5', api.create_lab_test(jsonb_build_object(
    'type', 'Coliform ' || current_setting('mw.sfx'), 'date', '2099-02-01', 'result', 'Old', 'fileId', pg_temp.mid('f1'), 'nextDue', '2099-02-10'
  ))) -> 'dueStatus',
  'null'::jsonb,
  'an older test of a type that has a newer one is not the latest -> dueStatus null'
);

select set_config('wrs.now', '2099-03-04T05:06:12Z', true);

select is(
  pg_temp.remember('c6', api.create_lab_test(jsonb_build_object(
    'type', 'Chem ' || current_setting('mw.sfx'), 'date', '2099-03-02', 'result', 'Within', 'fileId', pg_temp.mid('f1'), 'nextDue', '2099-03-05'
  ))) -> 'dueStatus',
  '"due"'::jsonb,
  'a newer Chem test becomes the latest: 2099-03-05 - 5 = 2099-02-28 <= today -> due'
);

select set_config('wrs.now', '2099-03-04T05:06:13Z', true);

select is(
  pg_temp.remember('c7', api.create_lab_test(jsonb_build_object(
    'type', 'Chem ' || current_setting('mw.sfx'), 'date', '2099-03-05', 'result', 'Planned', 'fileId', pg_temp.mid('f1'), 'nextDue', '2099-06-01'
  ))) -> 'dueStatus',
  'null'::jsonb,
  'a test dated after today is outside date <= today, so it is never the latest -> null'
);

select set_config('wrs.now', '2099-03-04T05:06:07.123Z', true);

select is(
  jsonb_build_object(
    'c1', pg_temp.lab_status('c1'), 'c2', pg_temp.lab_status('c2'), 'c3', pg_temp.lab_status('c3'), 'c4', pg_temp.lab_status('c4'),
    'c5', pg_temp.lab_status('c5'), 'c6', pg_temp.lab_status('c6'), 'c7', pg_temp.lab_status('c7'),
    't1', pg_temp.lab_status('t1'), 't2', pg_temp.lab_status('t2')
  ),
  '{"c1":"due","c2":null,"c3":"overdue","c4":"due","c5":null,"c6":"due","c7":null,"t1":null,"t2":"not_due"}'::jsonb,
  'list statuses: c2 lost latest to c6, c7 (future) does not displace c6; same type and date -> later createdAt (t2) is latest, 2099-03-20 - 5 > today -> not_due'
);

select is(
  (
    select jsonb_agg(x.value ->> 'id' order by x.ordinality)
    from jsonb_array_elements(api.list_lab_tests('{"pageSize":100}') -> 'items') with ordinality x
    where x.value ->> 'id' in (select c.id::text from mw_created c union all select i.id::text from mw_ids i where i.label in ('t1', 't2'))
  ),
  (select jsonb_agg(pg_temp.mid(l) order by n) from unnest(array['c7', 'c6', 'c1', 't2', 't1', 'c2', 'c4', 'c3', 'c5']) with ordinality as u (l, n)),
  'list order: date desc, createdAt desc, id desc (2099-03-01: c1 created 03-04 before t2 02:00 before t1 01:00)'
);

select is(
  api.list_lab_tests('{"page":2,"pageSize":2}') - 'items',
  jsonb_build_object('total', (select count(*) from public.lab_tests), 'page', 2, 'pageSize', 2),
  'total counts every lab test, page and pageSize echo the query'
);

select is(
  (select jsonb_agg(x.value ->> 'id') from jsonb_array_elements(api.list_lab_tests('{"page":2,"pageSize":2}') -> 'items') x),
  jsonb_build_array(pg_temp.mid('c1'), pg_temp.mid('t2')),
  'page 2 of size 2 holds the 3rd and 4th newest tests (nothing is dated after 2099-03-05 or between 03-01 and 03-02 besides the fixtures)'
);

select is(
  jsonb_build_array(
    pg_temp.error_of($$select api.list_lab_tests('{"page":0}')$$),
    pg_temp.error_of($$select api.list_lab_tests('{"pageSize":101}')$$),
    pg_temp.error_of(format($$select api.list_lab_tests(jsonb_build_object('q', %L))$$, repeat('x', 101)))
  ),
  jsonb_build_array(pg_temp.invalid('page'), pg_temp.invalid('pageSize'), pg_temp.invalid('q')),
  'labTestListQuerySchema = pageQuerySchema -> 400 validation on page, pageSize, q'
);

select is(
  jsonb_build_array(
    pg_temp.error_of($$select api.create_lab_test('[]')$$),
    pg_temp.error_of(format($$select api.create_lab_test(jsonb_build_object('type', '   ', 'date', 'bad', 'result', 'r', 'fileId', %L, 'nextDue', '2099-03-09'))$$, pg_temp.mid('f1'))),
    pg_temp.error_of(format($$select api.create_lab_test(jsonb_build_object('type', %L, 'date', '2099-03-01', 'result', 'r', 'fileId', %L, 'nextDue', '2099-03-09'))$$, repeat('x', 256), pg_temp.mid('f1'))),
    pg_temp.error_of(format($$select api.create_lab_test(jsonb_build_object('type', 't', 'date', '2099-02-29', 'result', 'r', 'fileId', %L, 'nextDue', '2099-03-09'))$$, pg_temp.mid('f1'))),
    pg_temp.error_of(format($$select api.create_lab_test(jsonb_build_object('type', 't', 'date', '2099-03-01', 'fileId', %L, 'nextDue', '2099-03-09'))$$, pg_temp.mid('f1'))),
    pg_temp.error_of($$select api.create_lab_test('{"type":"t","date":"2099-03-01","result":"r","fileId":"nope","nextDue":"2099-03-09"}')$$),
    pg_temp.error_of(format($$select api.create_lab_test(jsonb_build_object('type', 't', 'date', '2099-03-01', 'result', 'r', 'fileId', %L, 'nextDue', '2099-3-9'))$$, pg_temp.mid('f1')))
  ),
  jsonb_build_array(
    pg_temp.invalid('body'), pg_temp.invalid('type'), pg_temp.invalid('type'), pg_temp.invalid('date'),
    pg_temp.invalid('result'), pg_temp.invalid('fileId'), pg_temp.invalid('nextDue')
  ),
  'labTestBodySchema in field order: type trimmed 1..255 (blank, 256 chars), date ISO (2099-02-29 invalid), result required, fileId uuid, nextDue ISO -> 400; a bad type and a bad date report type first'
);

select is(
  pg_temp.error_of(format($$select api.create_lab_test(jsonb_build_object('type', 't', 'date', '2099-03-01', 'result', 'r', 'fileId', %L, 'nextDue', '2099-03-09'))$$, gen_random_uuid())),
  pg_temp.refused(422, 'reference.not_found', 'Referenced record not found.', '{"field":"fileId"}'),
  'an unknown fileId -> 422 reference.not_found on fileId'
);

select pg_temp.as_employee(pg_temp.pid('cashier'), 'cashier');

select is(
  jsonb_build_array(
    pg_temp.error_of($$select api.list_lab_tests()$$),
    pg_temp.error_of(format($$select api.create_lab_test(jsonb_build_object('type', 't', 'date', '2099-03-01', 'result', 'r', 'fileId', %L, 'nextDue', '2099-03-09'))$$, pg_temp.mid('f1')))
  ),
  jsonb_build_array(
    pg_temp.refused(403, 'auth.role_forbidden', 'Your role can''t do this.'),
    pg_temp.refused(403, 'auth.role_forbidden', 'Your role can''t do this.')
  ),
  'lab-test routes are owner only: cashier -> 403 auth.role_forbidden'
);

select pg_temp.as_employee(pg_temp.pid('cashier'), 'owner');

select is(
  pg_temp.error_of($$select api.list_lab_tests()$$),
  pg_temp.refused(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'cashier claiming owner on list_lab_tests -> 403 auth.role_not_held'
);

select pg_temp.as_postgres();

insert into public.lab_tests (id, created_at, type, date, result, next_due, created_by, file_id)
values (pg_temp.mid('o1'), '1990-01-01T00:00:00Z', 'Old ' || current_setting('mw.sfx'), '1990-01-01', 'ok', '1990-06-20', pg_temp.pid('owner'), pg_temp.mid('f1'));

select set_config('wrs.now', '1990-06-18T04:00:00Z', true);

select is(
  app.lab_test_json(pg_temp.mid('o1')) -> 'dueStatus',
  '"not_due"'::jsonb,
  'no labTest.reminderDays in effect on 1990-06-18 -> reminderDays ?? 0: 1990-06-20 - 0 > 1990-06-18 -> not_due (7 days would make it due)'
);

select * from finish();
rollback;
