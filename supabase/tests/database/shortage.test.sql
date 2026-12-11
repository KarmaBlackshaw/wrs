begin;
create extension if not exists pgtap with schema extensions;

select plan(90);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table sh_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into sh_ids (label) values (did.label) on conflict do nothing;
  select i.id from sh_ids i where i.label = did.label;
$$;

create temp table sh_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from sh_results r where r.label = res.label
$$;

create function pg_temp.rpc(persona text, workspace text, statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_state text;
  error_message text;
  error_detail text;
begin
  if persona = 'anon' then
    perform pg_temp.as_anon();
  elsif persona = 'postgres' then
    perform pg_temp.as_postgres();
  else
    perform pg_temp.as_employee(pg_temp.did(persona), workspace);
  end if;

  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then jsonb_strip_nulls(jsonb_build_object(
          'error', error_message::jsonb ->> 'code',
          'status', (error_detail::jsonb ->> 'status')::int,
          'message', error_message::jsonb ->> 'message',
          'details', (error_message::jsonb ->> 'details')::jsonb
        ))
        else jsonb_build_object('error', error_state)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.call(body jsonb, persona text default 'cash', workspace text default 'cashier')
returns jsonb
language sql
as $$
  select pg_temp.rpc(call.persona, call.workspace, format('select api.create_shortage(%L)', call.body))
$$;

create function pg_temp.err(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select pg_temp.err(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.body(trip text, cash integer, containers integer)
returns jsonb
language sql
as $$
  select jsonb_build_object('source', 'trip', 'refId', pg_temp.did(body.trip), 'cash', body.cash, 'containers', body.containers)
$$;

create function pg_temp.rows_for(trip text)
returns bigint
language sql
as $$
  select count(*) from public.shortages s where s.ref_id = pg_temp.did(rows_for.trip)
$$;

create temp table sh_existing as
select s.id from public.shortages s;

select seed.run_history(2, array[1, 9]);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

create temp table sh_history as
select s.*
from public.shortages s
where s.source = 'trip' and s.id not in (select e.id from sh_existing e);

select ok(
  exists (
    select 1
    from seed.hooks h
    where h.idx = 9
      and h.name = 'trip_shortages'
      and h.day_fn::regprocedure = 'seed.hook_trip_shortages_day(date, boolean, uuid)'::regprocedure
      and h.after_fn is null
  ),
  'hook 70 is registered at fixed PRNG index 9 as trip_shortages with a day function and no after function'
);

select ok(
  (select count(*) from sh_history) >= 1,
  'the history run records at least one trip shortage: today always passes the 12% gate and hook 10 always leaves its third rider''s trip received'
);

select ok(
  (
    select coalesce(
      bool_and(
        h.source = 'trip'
        and h.cash in (0, 2000, 3500, 5000)
        and h.containers in (0, 1)
        and (h.cash <> 0 or h.containers = 1)
        and h.dismissed_at is null
        and h.deducted_run_id is null
        and h.excluded_run_id is null
        and exists (select 1 from public.trips t where t.id = h.ref_id and t.rider_id = h.employee_id and t.status in ('returned', 'reconciled'))
        and app.employee_has_permission(h.employee_id, 'trips.drive')
      ),
      true
    )
    from sh_history h
  ),
  'every seeded shortage is on a received trip, belongs to the rider who drove it (who holds trips.drive), draws its cash from 0/2000/3500/5000, and takes 1 container when cash is 0, otherwise 0 or 1; none is dismissed, deducted or excluded'
);

select is(
  (select count(distinct h.ref_id) from sh_history h),
  (select count(*) from sh_history),
  'no trip carries two seeded shortages'
);

select ok(
  (
    select coalesce(
      bool_and(
        app.manila_date(h.created_at) = app.manila_date(t.loaded_at)
        and h.created_at >= t.loaded_at
      ),
      true
    )
    from sh_history h
    join public.trips t on t.id = h.ref_id
  ),
  'every seeded shortage is created on the Manila day its trip was loaded, at or after the load time'
);

select ok(
  (select coalesce(bool_and(app.to_shortage(v)::text not like '%+00:00%'), true) from app.shortage_v v join sh_history h on h.id = v.id),
  'no seeded shortage renders a +00:00 timestamp through app.to_shortage'
);

create temp table sh_people (
  label text primary key,
  username text not null
);

insert into sh_people (label, username)
select p.label, 'Sh_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('cash'), ('boss'), ('rider'), ('rider2'), ('multi'), ('wash'), ('deda'), ('dedb')) as p (label);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from sh_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester', pg_temp.builtin_role_id(r.role::public.role)
from sh_people p
join (values
  ('cash', 'cashier'),
  ('boss', 'owner'),
  ('rider', 'rider'),
  ('rider2', 'rider'),
  ('multi', 'cashier'),
  ('wash', 'washer'),
  ('deda', 'rider'),
  ('dedb', 'rider')
) as r (label, role) on r.label = p.label;

select pg_temp.give_roles(pg_temp.did('multi'), 'cashier', 'rider');

insert into public.trips (id, rider_id, created_by, status, loaded_at)
values
  (pg_temp.did('h_a'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2020-06-15 01:00:00+08'),
  (pg_temp.did('h_b'), pg_temp.did('rider2'), pg_temp.did('boss'), 'reconciled', '2020-06-15 10:00:00+08'),
  (pg_temp.did('h_open'), pg_temp.did('rider'), pg_temp.did('boss'), 'open', '2020-06-15 11:00:00+08'),
  (pg_temp.did('h_prev'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2020-06-14 23:59:59.999+08'),
  (pg_temp.did('h_next'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2020-06-16 00:00:00+08'),
  (pg_temp.did('trip_open'), pg_temp.did('rider'), pg_temp.did('boss'), 'open', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_returning'), pg_temp.did('rider'), pg_temp.did('boss'), 'returning', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_ret_a'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_rec'), pg_temp.did('rider2'), pg_temp.did('boss'), 'reconciled', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_dup'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_drawer'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_multi'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_max'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_cont'), pg_temp.did('rider2'), pg_temp.did('boss'), 'returned', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_val'), pg_temp.did('rider'), pg_temp.did('boss'), 'returned', '2031-02-10T00:00:00Z'),
  (pg_temp.did('trip_rm'), pg_temp.did('rider'), pg_temp.did('boss'), 'open', '2031-02-10T00:00:00Z');

create function pg_temp.hook_rows()
returns jsonb
language sql
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'trip', case s.ref_id when pg_temp.did('h_a') then 'h_a' when pg_temp.did('h_b') then 'h_b' else s.ref_id::text end,
        'employee', case s.employee_id when pg_temp.did('rider') then 'rider' when pg_temp.did('rider2') then 'rider2' else s.employee_id::text end,
        'cash', s.cash,
        'containers', s.containers,
        'createdAt', app.iso(s.created_at)
      )
      order by s.created_at, s.id
    ),
    '[]'::jsonb
  )
  from public.shortages s
  where s.dismissed_at is null and s.ref_id in (pg_temp.did('h_a'), pg_temp.did('h_b'), pg_temp.did('h_open'), pg_temp.did('h_prev'), pg_temp.did('h_next'))
$$;

create function pg_temp.hook_reset()
returns void
language sql
as $$
  update public.shortages s
  set dismissed_at = '2020-06-15T12:00:00Z'
  where s.dismissed_at is null and s.ref_id in (pg_temp.did('h_a'), pg_temp.did('h_b'), pg_temp.did('h_open'), pg_temp.did('h_prev'), pg_temp.did('h_next'))
$$;

select seed.reset_prng();
select seed.hook_trip_shortages_day(date '2020-06-15', true, null);

select is(
  pg_temp.hook_rows(),
  '[{"trip":"h_a","employee":"rider","cash":5000,"containers":1,"createdAt":"2020-06-15T09:20:00.000Z"}]'::jsonb,
  'hook day, today, fresh stream: draw 1 = 0.19873 picks index floor(0.19873 * 2) = 0 of the two received trips loaded that Manila day (h_a 01:00, h_b 10:00; the open trip and the trips at 23:59:59.999 the day before and 00:00 the day after are excluded); draw 2 = 0.85121 picks 5000 (index 3 of 4); draw 3 = 0.14177 < 0.3 gives 1 container; recorded for the rider at 17:20 Manila = 09:20Z'
);

select is(
  round(seed.rand(9)::numeric, 5),
  0.82167::numeric,
  'hook day, today, fresh stream: exactly 3 draws were consumed (between, cash, containers), so the next draw is draw 4 = 0.82167'
);

select pg_temp.hook_reset();
select seed.reset_prng();
select seed.rand(9) from generate_series(1, 8);
select seed.hook_trip_shortages_day(date '2020-06-15', true, null);

select is(
  pg_temp.hook_rows(),
  '[{"trip":"h_a","employee":"rider","cash":3500,"containers":0,"createdAt":"2020-06-15T09:20:00.000Z"}]'::jsonb,
  'hook day, after 8 draws: draw 9 = 0.13086 picks index 0 (h_a); draw 10 = 0.63229 picks 3500 (index 2); draw 11 = 0.69802 >= 0.3 gives 0 containers'
);

select is(
  round(seed.rand(9)::numeric, 5),
  0.58729::numeric,
  'hook day, after 8 draws: 3 draws consumed, so the next draw is draw 12 = 0.58729'
);

select pg_temp.hook_reset();
select seed.reset_prng();
select seed.rand(9) from generate_series(1, 11);
select seed.hook_trip_shortages_day(date '2020-06-15', true, null);

select is(
  pg_temp.hook_rows(),
  '[{"trip":"h_b","employee":"rider2","cash":2000,"containers":0,"createdAt":"2020-06-15T09:20:00.000Z"}]'::jsonb,
  'hook day, after 11 draws: draw 12 = 0.58729 picks index floor(0.58729 * 2) = 1 (h_b, driven by rider2); draw 13 = 0.28343 picks 2000 (index 1); draw 14 = 0.93782 >= 0.3 gives 0 containers'
);

select is(
  round(seed.rand(9)::numeric, 5),
  0.28702::numeric,
  'hook day, after 11 draws: 3 draws consumed, so the next draw is draw 15 = 0.28702'
);

select pg_temp.hook_reset();
select seed.reset_prng();
select seed.rand(9) from generate_series(1, 22);
select seed.hook_trip_shortages_day(date '2020-06-15', true, null);

select is(
  pg_temp.hook_rows(),
  '[{"trip":"h_b","employee":"rider2","cash":0,"containers":1,"createdAt":"2020-06-15T09:20:00.000Z"}]'::jsonb,
  'hook day, after 22 draws: draw 23 = 0.87369 picks h_b; draw 24 = 0.18982 picks cash 0 (index 0), which forces 1 container'
);

select is(
  round(seed.rand(9)::numeric, 5),
  0.67728::numeric,
  'hook day, cash 0: only 2 draws consumed (the containers draw is skipped when cash is 0), so the next draw is draw 25 = 0.67728'
);

select pg_temp.hook_reset();
select seed.reset_prng();
select seed.hook_trip_shortages_day(date '2020-06-15', false, null);

select is(
  pg_temp.hook_rows(),
  '[]'::jsonb,
  'hook day, a past day, fresh stream: the gate draw 1 = 0.19873 >= 0.12, so nothing is recorded'
);

select is(
  round(seed.rand(9)::numeric, 5),
  0.85121::numeric,
  'hook day, gate closed: only the gate draw was consumed, so the next draw is draw 2 = 0.85121'
);

select seed.reset_prng();
select seed.rand(9) from generate_series(1, 26);
select seed.hook_trip_shortages_day(date '2020-06-15', false, null);

select is(
  pg_temp.hook_rows(),
  '[{"trip":"h_b","employee":"rider2","cash":0,"containers":1,"createdAt":"2020-06-15T09:20:00.000Z"}]'::jsonb,
  'hook day, a past day, after 26 draws: gate draw 27 = 0.04809 < 0.12 passes; draw 28 = 0.87631 picks h_b; draw 29 = 0.20454 picks cash 0 (index 0) and 1 container'
);

select is(
  round(seed.rand(9)::numeric, 5),
  0.52636::numeric,
  'hook day, a past day, gate open: 3 draws consumed (gate, between, cash), so the next draw is draw 30 = 0.52636'
);

select pg_temp.hook_reset();
select seed.reset_prng();
select seed.hook_trip_shortages_day(date '2020-06-20', true, null);

select is(
  (select count(*) from public.shortages s where s.created_at >= '2020-06-20T00:00:00Z' and s.created_at < '2020-06-21T00:00:00Z'),
  0::bigint,
  'hook day, a day with no received trip: nothing is recorded'
);

select is(
  round(seed.rand(9)::numeric, 5),
  0.85121::numeric,
  'hook day, empty day: the between draw is still consumed (draw 1), so the next draw is draw 2 = 0.85121'
);

select set_config('wrs.now', '2031-03-01T02:00:00.000Z', true);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname, p.prosecdef, p.provolatile) in (
      ('api', 'create_shortage', false, 'v'),
      ('app', 'create_shortage', true, 'v'),
      ('app', 'record_shortage', true, 'v'),
      ('app', 'deductible_shortages', false, 's'),
      ('app', 'to_shortage', false, 's'),
      ('app', 'shortage_status', false, 'i')
    )),
  6::bigint,
  'the api wrapper is security invoker with the volatility of its app function (volatile write); the app write functions are security definer; the helpers are plain stable/immutable'
);

select ok(
  (
    select bool_and(p.proconfig @> array['search_path=""'])
    from pg_proc p
    where p.oid in (
      'app.record_shortage(jsonb)'::regprocedure,
      'app.create_shortage(jsonb)'::regprocedure,
      'app.deductible_shortages(uuid, uuid)'::regprocedure,
      'app.to_shortage(app.shortage_v)'::regprocedure,
      'app.shortage_status(uuid, timestamptz)'::regprocedure,
      'api.create_shortage(jsonb)'::regprocedure
    )
  ),
  'every new function pins search_path to the empty string'
);

select ok(
  (select c.reloptions @> array['security_invoker=true'] from pg_class c where c.oid = 'app.shortage_v'::regclass),
  'app.shortage_v is a security_invoker view'
);

select is(
  pg_temp.rpc('anon', null, 'select api.create_shortage(''{}'')'),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.create_shortage: execute is granted to authenticated only'
);

select is(
  pg_temp.rpc('cash', 'cashier', s.statement),
  '{"error":"42501"}'::jsonb,
  format('authenticated cannot run the internal helper behind: %s', s.statement)
)
from (values
  ('select app.record_shortage(''{}'')'),
  ('select app.deductible_shortages(null, null)'),
  ('select app.shortage_status(null, null)'),
  ('select app.to_shortage(null)'),
  ('select to_jsonb(count(*)) from app.shortage_v')
) as s (statement);

select is(
  pg_temp.call(pg_temp.body('trip_val', 1000, 0), 'rider', 'rider'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'gate: a rider acting as rider is refused with auth.role_forbidden (the route allows cashier and owner only)'
);

select is(
  pg_temp.call(pg_temp.body('trip_val', 1000, 0), 'wash', 'washer'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'gate: a washer acting as washer is refused with auth.role_forbidden'
);

select is(
  pg_temp.call(pg_temp.body('trip_val', 1000, 0), 'rider', 'cashier'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'gate: a rider claiming the cashier role in x-workspace is refused with auth.role_not_held'
);

select is(
  pg_temp.call(pg_temp.body('trip_val', 1000, 0), 'cash', null),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'gate: a missing x-workspace header is refused with auth.role_not_held'
);

select is(
  pg_temp.call(pg_temp.body('trip_val', 0, 0), 'multi', 'rider'),
  pg_temp.err(422, 'validation', 'A shortage needs cash or containers.', '{"field":"cash"}'),
  'workspace: a user holding cashier and rider permissions passes the gate when acting from the rider workspace and reaches the domain check (DB11)'
);

select is(
  pg_temp.rows_for('trip_val'),
  0::bigint,
  'refused calls wrote no shortage'
);

select is(
  pg_temp.call('[]'::jsonb),
  pg_temp.invalid('body'),
  'validation: a JSON array body is refused on field body'
);

select is(
  pg_temp.call('null'::jsonb),
  pg_temp.invalid('body'),
  'validation: a JSON null body is refused on field body'
);

select is(
  pg_temp.call(b.body),
  pg_temp.invalid(b.field),
  format('validation: %s is refused on field %s', b.body, b.field)
)
from (values
  ('{"refId":"00000000-0000-4000-8000-000000000001","cash":100,"containers":0}'::jsonb, 'source'),
  ('{"source":"drawer","refId":"00000000-0000-4000-8000-000000000001","cash":100,"containers":0}'::jsonb, 'source'),
  ('{"source":5,"refId":"00000000-0000-4000-8000-000000000001","cash":100,"containers":0}'::jsonb, 'source'),
  ('{"source":"trip","cash":100,"containers":0}'::jsonb, 'refId'),
  ('{"source":"trip","refId":"nope","cash":100,"containers":0}'::jsonb, 'refId'),
  ('{"source":"trip","refId":5,"cash":100,"containers":0}'::jsonb, 'refId'),
  ('{"source":"trip","refId":null,"cash":100,"containers":0}'::jsonb, 'refId'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","containers":0}'::jsonb, 'cash'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":null,"containers":0}'::jsonb, 'cash'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":-1,"containers":0}'::jsonb, 'cash'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":1.5,"containers":0}'::jsonb, 'cash'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":"100","containers":0}'::jsonb, 'cash'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":2147483648,"containers":0}'::jsonb, 'cash'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":100}'::jsonb, 'containers'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":100,"containers":-1}'::jsonb, 'containers'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":100,"containers":0.5}'::jsonb, 'containers'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":100,"containers":"1"}'::jsonb, 'containers'),
  ('{"source":"x","refId":"nope","cash":-1,"containers":-1}'::jsonb, 'source'),
  ('{"source":"trip","refId":"nope","cash":-1,"containers":-1}'::jsonb, 'refId'),
  ('{"source":"trip","refId":"00000000-0000-4000-8000-000000000001","cash":-1,"containers":-1}'::jsonb, 'cash')
) as b (body, field);

select is(
  pg_temp.call(pg_temp.body('trip_val', 0, 0)),
  pg_temp.err(422, 'validation', 'A shortage needs cash or containers.', '{"field":"cash"}'),
  'domain: cash 0 and containers 0 is refused 422 validation on field cash'
);

select is(
  pg_temp.call(jsonb_build_object('source', 'trip', 'refId', '00000000-0000-4000-8000-0000000000ff', 'cash', 0, 'containers', 0)),
  pg_temp.err(422, 'validation', 'A shortage needs cash or containers.', '{"field":"cash"}'),
  'domain order: the zero check runs before the trip lookup, so an unknown trip with cash 0 and containers 0 still reports the zero error'
);

select is(
  pg_temp.call(jsonb_build_object('source', 'trip', 'refId', '00000000-0000-4000-8000-0000000000ff', 'cash', 100, 'containers', 0)),
  pg_temp.err(422, 'reference.not_found', 'Trip not found.', '{"field":"refId"}'),
  'domain: an unknown trip id is refused 422 reference.not_found on field refId'
);

select is(
  pg_temp.call(pg_temp.body(t.trip, 100, 0)),
  pg_temp.err(409, 'trip.not_returned', 'A shortage can only be recorded on a received trip.', jsonb_build_object('status', t.status)),
  format('domain: a %s trip is refused 409 trip.not_returned carrying its status', t.status)
)
from (values ('trip_open', 'open'), ('trip_returning', 'returning')) as t (trip, status);

select is(
  pg_temp.rows_for('trip_val') + pg_temp.rows_for('trip_open') + pg_temp.rows_for('trip_returning'),
  0::bigint,
  'refused validation and domain calls wrote no shortage'
);

insert into sh_results (label, body)
values ('ok_a', pg_temp.call(pg_temp.body('trip_ret_a', 3500, 2)));

select is(
  pg_temp.res('ok_a') - 'id' - 'updatedAt',
  jsonb_build_object(
    'employeeId', pg_temp.did('rider'),
    'employeeName', 'Rider Tester',
    'source', 'trip',
    'refId', pg_temp.did('trip_ret_a'),
    'cash', 3500,
    'containers', 2,
    'status', 'pending',
    'excludedRunId', null,
    'exclusionReason', null,
    'deductedRunId', null,
    'dismissedAt', null,
    'dismissReason', null,
    'dismissedById', null,
    'dismissedByName', null,
    'createdAt', '2031-03-01T02:00:00.000Z'
  ),
  'success: a cashier records a shortage of 3500 cash and 2 containers on a returned trip; it is credited to the trip''s rider (not the actor), starts pending with every nullable field null, and createdAt is the request clock rendered with a Z suffix'
);

select ok(
  app.is_uuid(pg_temp.res('ok_a') ->> 'id')
    and pg_temp.res('ok_a') ->> 'updatedAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$'
    and pg_temp.res('ok_a')::text not like '%+00:00%',
  'success: the result carries a uuid id and an updatedAt timestamp in the Z format, and no +00:00 anywhere'
);

select is(
  (select jsonb_build_object('employee', s.employee_id, 'source', s.source, 'ref', s.ref_id, 'cash', s.cash, 'containers', s.containers)
   from public.shortages s where s.id = (pg_temp.res('ok_a') ->> 'id')::uuid),
  jsonb_build_object('employee', pg_temp.did('rider'), 'source', 'trip', 'ref', pg_temp.did('trip_ret_a'), 'cash', 3500, 'containers', 2),
  'success: exactly the returned values are stored on the shortages row'
);

insert into sh_results (label, body)
values ('ok_rec', pg_temp.call(pg_temp.body('trip_rec', 2000, 0), 'boss', 'owner'));

select is(
  pg_temp.res('ok_rec') - 'id' - 'updatedAt',
  jsonb_build_object(
    'employeeId', pg_temp.did('rider2'),
    'employeeName', 'Rider2 Tester',
    'source', 'trip',
    'refId', pg_temp.did('trip_rec'),
    'cash', 2000,
    'containers', 0,
    'status', 'pending',
    'excludedRunId', null,
    'exclusionReason', null,
    'deductedRunId', null,
    'dismissedAt', null,
    'dismissReason', null,
    'dismissedById', null,
    'dismissedByName', null,
    'createdAt', '2031-03-01T02:00:00.000Z'
  ),
  'success: an owner records 2000 cash and 0 containers on a reconciled trip, credited to its rider rider2'
);

select is(
  pg_temp.call(pg_temp.body('trip_multi', 500, 0), 'multi', 'cashier') ->> 'employeeId',
  pg_temp.did('rider')::text,
  'workspace: a user holding cashier and rider permissions succeeds when acting from the cashier workspace'
);

select is(
  pg_temp.call(pg_temp.body('trip_max', 2147483647, 0)) ->> 'cash',
  '2147483647',
  'boundary: cash may be exactly 2147483647, the largest integer money value'
);

select is(
  pg_temp.call(pg_temp.body('trip_cont', 0, 3)) ->> 'containers',
  '3',
  'boundary: cash 0 with 3 containers is a valid containers-only shortage'
);

insert into sh_results (label, body)
values ('dup_1', pg_temp.call(pg_temp.body('trip_dup', 1000, 0)));

select is(
  pg_temp.call(pg_temp.body('trip_dup', 1500, 1)),
  pg_temp.err(409, 'conflict', 'A shortage is already recorded for this trip.', jsonb_build_object('shortageId', pg_temp.res('dup_1') ->> 'id')),
  'domain: a second open shortage on the same trip is refused 409 conflict naming the first shortage id'
);

select is(
  pg_temp.rows_for('trip_dup'),
  1::bigint,
  'conflict: the refused call wrote nothing'
);

update public.shortages
set dismissed_at = '2031-03-01T03:00:00Z', dismissed_by = pg_temp.did('boss'), dismiss_reason = 'forgiven'
where id = (pg_temp.res('dup_1') ->> 'id')::uuid;

select set_config('wrs.now', '2031-03-01T02:00:00.000Z', true);

insert into sh_results (label, body)
values ('dup_2', pg_temp.call(pg_temp.body('trip_dup', 1500, 1)));

select ok(
  pg_temp.res('dup_2') ->> 'id' <> pg_temp.res('dup_1') ->> 'id'
    and pg_temp.res('dup_2') ->> 'cash' = '1500'
    and pg_temp.rows_for('trip_dup') = 2,
  'domain: once the first shortage is dismissed a new one may be recorded on the same trip (2 rows: 1 dismissed, 1 pending)'
);

insert into public.shortages (id, employee_id, source, ref_id, cash)
values (pg_temp.did('drawer_sh'), pg_temp.did('cash'), 'drawer', pg_temp.did('trip_drawer'), 500);

select is(
  pg_temp.call(pg_temp.body('trip_drawer', 700, 0)) ->> 'cash',
  '700',
  'domain: an existing drawer-source shortage whose ref_id equals the trip id does not block a trip shortage (the duplicate check filters source = trip)'
);

select set_config('wrs.mode', 'record', true);
select set_config('wrs.violations', '', true);

select is(
  pg_temp.rpc('postgres', null, format('select app.record_shortage(%L)', pg_temp.body('trip_rm', 900, 0))) ->> 'status',
  'pending',
  'record mode: a not-returned trip does not abort; the shortage is still written'
);

select is(
  current_setting('wrs.violations')::jsonb,
  '[{"code":"trip.not_returned","message":"A shortage can only be recorded on a received trip.","details":{"status":"open"}}]'::jsonb,
  'record mode: the trip.not_returned violation is collected with the trip status instead of raised'
);

select set_config('wrs.mode', '', true);
select set_config('wrs.violations', '', true);

select is(
  pg_temp.rows_for('trip_rm'),
  1::bigint,
  'record mode: the open trip now carries its one shortage'
);

select is(
  app.shortage_status(s.run_id, s.dismissed),
  s.expected,
  format('shortage_status(%s, %s) is %s: a deducting run wins over a dismissal, a dismissal wins over pending', s.run_id, s.dismissed, s.expected)
)
from (values
  (null::uuid, null::timestamptz, 'pending'),
  ('00000000-0000-4000-8000-0000000000a1'::uuid, null::timestamptz, 'deducted'),
  (null::uuid, '2031-03-01T00:00:00Z'::timestamptz, 'dismissed'),
  ('00000000-0000-4000-8000-0000000000a1'::uuid, '2031-03-01T00:00:00Z'::timestamptz, 'deducted')
) as s (run_id, dismissed, expected);

insert into public.pay_runs (id, frequency, period_start, period_end)
values
  (pg_temp.did('run1'), 'daily', '2031-01-01', '2031-01-01'),
  (pg_temp.did('run2'), 'daily', '2031-01-02', '2031-01-02');

create temp table sh_fx (n integer primary key, id uuid not null);

insert into sh_fx (n, id)
select g, ('d0000000-0000-4000-8000-00000000000' || g)::uuid
from generate_series(1, 7) g;

insert into public.shortages (id, employee_id, source, ref_id, cash, containers, excluded_run_id, exclusion_reason, deducted_run_id, dismissed_at, dismiss_reason, dismissed_by, created_at, updated_at)
select f.id, v.employee, 'trip', gen_random_uuid(), v.cash, 0, v.excluded, v.reason, v.deducted, v.dismissed_at, v.dismiss_reason, v.dismissed_by, v.created_at, v.created_at
from sh_fx f
join (values
  (1, pg_temp.did('deda'), 1000, null::uuid, null::text, null::uuid, null::timestamptz, null::text, null::uuid, '2031-02-01T00:00:00Z'::timestamptz),
  (2, pg_temp.did('deda'), 2000, pg_temp.did('run1'), 'waived', null::uuid, null::timestamptz, null::text, null::uuid, '2031-02-02T00:00:00Z'::timestamptz),
  (3, pg_temp.did('deda'), 3000, null::uuid, null::text, null::uuid, '2031-02-03T06:00:00Z'::timestamptz, 'forgiven', pg_temp.did('boss'), '2031-02-03T00:00:00Z'::timestamptz),
  (4, pg_temp.did('deda'), 4000, null::uuid, null::text, pg_temp.did('run2'), null::timestamptz, null::text, null::uuid, '2031-02-04T00:00:00Z'::timestamptz),
  (5, pg_temp.did('deda'), 5000, pg_temp.did('run2'), 'late', null::uuid, null::timestamptz, null::text, null::uuid, '2031-02-05T00:00:00Z'::timestamptz),
  (6, pg_temp.did('dedb'), 6000, null::uuid, null::text, null::uuid, null::timestamptz, null::text, null::uuid, '2031-02-01T00:00:00Z'::timestamptz),
  (7, pg_temp.did('deda'), 7000, null::uuid, null::text, null::uuid, null::timestamptz, null::text, null::uuid, '2031-02-05T00:00:00Z'::timestamptz)
) as v (n, employee, cash, excluded, reason, deducted, dismissed_at, dismiss_reason, dismissed_by, created_at) on v.n = f.n;

create function pg_temp.fx(n integer)
returns uuid
language sql
as $$
  select f.id from sh_fx f where f.n = fx.n
$$;

create function pg_temp.deductible_ids(employee text, run uuid)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(s.value ->> 'id' order by s.n), '[]'::jsonb)
  from jsonb_array_elements(app.deductible_shortages(pg_temp.did(deductible_ids.employee), deductible_ids.run)) with ordinality as s (value, n)
$$;

create function pg_temp.fxlist(variadic ns integer[])
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(pg_temp.fx(l.n)::text order by l.n2), '[]'::jsonb)
  from unnest(fxlist.ns) with ordinality as l (n, n2)
$$;

select is(
  pg_temp.deductible_ids('deda', pg_temp.did('run1')),
  pg_temp.fxlist(1, 5, 7),
  'deductible_shortages(deda, run1): pending 1000 (#1) kept; #2 is excluded from run1; #3 is dismissed; #4 is deducted in run2; #5 was excluded from run2 only, so it counts for run1; #7 kept. Order is createdAt then id: #1 (02-01), #5 and #7 tie at 02-05 and the lower id #5 comes first'
);

select is(
  pg_temp.deductible_ids('deda', pg_temp.did('run2')),
  pg_temp.fxlist(1, 2, 7),
  'deductible_shortages(deda, run2): #2 (excluded from run1 only) now counts; #5 is excluded from run2 so it drops; order #1, #2, #7'
);

select is(
  pg_temp.deductible_ids('deda', gen_random_uuid()),
  pg_temp.fxlist(1, 2, 5, 7),
  'deductible_shortages(deda, a run no shortage mentions): every pending, non-excluded-elsewhere shortage counts, so #1, #2, #5, #7; dismissed #3 and deducted #4 never do'
);

select is(
  pg_temp.deductible_ids('dedb', pg_temp.did('run1')),
  pg_temp.fxlist(6),
  'deductible_shortages is scoped to one employee: dedb sees only #6'
);

select is(
  app.deductible_shortages(pg_temp.did('boss'), pg_temp.did('run1')),
  '[]'::jsonb,
  'deductible_shortages for an employee with no shortages is an empty array, not null'
);

select is(
  app.deductible_shortages(pg_temp.did('dedb'), pg_temp.did('run1')),
  jsonb_build_array(jsonb_build_object(
    'id', pg_temp.fx(6),
    'employeeId', pg_temp.did('dedb'),
    'employeeName', 'Dedb Tester',
    'source', 'trip',
    'refId', (select s.ref_id from public.shortages s where s.id = pg_temp.fx(6)),
    'cash', 6000,
    'containers', 0,
    'status', 'pending',
    'excludedRunId', null,
    'exclusionReason', null,
    'deductedRunId', null,
    'dismissedAt', null,
    'dismissReason', null,
    'dismissedById', null,
    'dismissedByName', null,
    'createdAt', '2031-02-01T00:00:00.000Z',
    'updatedAt', '2031-02-01T00:00:00.000Z'
  )),
  'deductible_shortages returns the full shortage wire shape in camelCase with Z timestamps'
);

select is(
  (select app.to_shortage(v) from app.shortage_v v where v.id = pg_temp.fx(3)),
  jsonb_build_object(
    'id', pg_temp.fx(3),
    'employeeId', pg_temp.did('deda'),
    'employeeName', 'Deda Tester',
    'source', 'trip',
    'refId', (select s.ref_id from public.shortages s where s.id = pg_temp.fx(3)),
    'cash', 3000,
    'containers', 0,
    'status', 'dismissed',
    'excludedRunId', null,
    'exclusionReason', null,
    'deductedRunId', null,
    'dismissedAt', '2031-02-03T06:00:00.000Z',
    'dismissReason', 'forgiven',
    'dismissedById', pg_temp.did('boss'),
    'dismissedByName', 'Boss Tester',
    'createdAt', '2031-02-03T00:00:00.000Z',
    'updatedAt', '2031-02-03T00:00:00.000Z'
  ),
  'to_shortage of a dismissed shortage: status dismissed, dismissedAt in Z format, and the dismisser''s joined full name'
);

select is(
  (select (j ->> 'status') || '/' || (j ->> 'excludedRunId') || '/' || (j ->> 'exclusionReason') from (select app.to_shortage(v) as j from app.shortage_v v where v.id = pg_temp.fx(2)) x),
  'pending/' || pg_temp.did('run1') || '/waived',
  'to_shortage of an excluded shortage stays pending and carries excludedRunId and exclusionReason'
);

select is(
  (select (j ->> 'status') || '/' || (j ->> 'deductedRunId') from (select app.to_shortage(v) as j from app.shortage_v v where v.id = pg_temp.fx(4)) x),
  'deducted/' || pg_temp.did('run2'),
  'to_shortage of a deducted shortage reports deducted and its deductedRunId'
);

select * from finish();
rollback;
