begin;
create extension if not exists pgtap with schema extensions;

select plan(73);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table ab_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into ab_ids (label) values (cid.label) on conflict do nothing;
  select i.id from ab_ids i where i.label = cid.label;
$$;

create function pg_temp.cu(n integer)
returns uuid
language sql
immutable
as $$
  select format('ab5e0000-0000-4000-8000-%s', lpad(cu.n::text, 12, '0'))::uuid
$$;

create temp table ab_tokens (
  label text primary key,
  value text not null
);

insert into ab_tokens (label, value)
values
  ('phone', 'abp' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok(label text)
returns text
language sql
stable
as $$
  select t.value from ab_tokens t where t.label = tok.label
$$;

create function pg_temp.rpc(persona text, active_role text, statement text)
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
  else
    perform pg_temp.as_employee(pg_temp.cid(persona), active_role);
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

create function pg_temp.preview(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(preview.persona, preview.active_role, format('select api.preview_absence(%L::jsonb)', preview.body))
$$;

create function pg_temp.create_absence(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(create_absence.persona, create_absence.active_role, format('select api.create_absence(%L::jsonb)', create_absence.body))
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

create function pg_temp.forbidden()
returns jsonb
language sql
immutable
as $$
  select pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')
$$;

create function pg_temp.not_held()
returns jsonb
language sql
immutable
as $$
  select pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.')
$$;

create function pg_temp.body(employee text, first_day text, last_day text, coverage jsonb default null)
returns jsonb
language sql
as $$
  select jsonb_build_object('employeeId', pg_temp.cid(body.employee), 'from', body.first_day, 'to', body.last_day)
    || case when body.coverage is null then '{}'::jsonb else jsonb_build_object('coverage', body.coverage) end
$$;

create function pg_temp.cover(customer integer, rider text)
returns jsonb
language sql
as $$
  select jsonb_build_object('customerId', pg_temp.cu(cover.customer), 'coveringRiderId', pg_temp.cid(cover.rider))
$$;

create function pg_temp.assign(customer integer, customer_name text, rider text, rider_name text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'customerId', pg_temp.cu(assign.customer),
    'customerName', assign.customer_name,
    'coveringRiderId', pg_temp.cid(assign.rider),
    'coveringRiderName', assign.rider_name
  )
$$;

create function pg_temp.option(rider text, rider_name text)
returns jsonb
language sql
as $$
  select jsonb_build_object('id', pg_temp.cid(option.rider), 'name', option.rider_name)
$$;

create temp table ab_pre_absences as
select a.id from public.absences a;

create temp table ab_pre_coverage as
select ca.absence_id, ca.customer_id from public.coverage_assignments ca;

select is(
  (select jsonb_build_array(h.name, h.day_fn, h.after_fn) from seed.hooks h where h.idx = 12),
  jsonb_build_array('absences', null, 'seed.hook_absences_after(date[],date)'),
  'hook 85 is registered at fixed PRNG index 12 with no day function and an after function, as 85_absences.ts exports only after()'
);

select is(
  (
    select count(*)::int
    from unnest(array['seed.hook_absences_create(uuid,date,date)', 'seed.hook_absences_after(date[],date)']) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'the two hook functions are executable by neither anon nor authenticated'
);

create temp view ab_hook_today as
select (seed.window(2))[3] as day;

create temp view ab_due as
select c.id
from public.customers c
join app.customer_balances_v b on b.customer_id = c.id
where c.rider_id = seed.scoped_id(1, 4)
  and (b.next_due_on is null or b.next_due_on <= (select h.day + 1 from ab_hook_today h));

select lives_ok(
  $$select seed.run_history(2, array[12])$$,
  'run_history(2, [12]) over 3 days creates the rider2 absence: the 3-day window has no past Sunday, so only the today..today+1 absence runs'
);

create temp view ab_new as
select a.* from public.absences a where a.id not in (select p.id from ab_pre_absences p);

create temp view ab_new_coverage as
select ca.* from public.coverage_assignments ca where ca.absence_id in (select n.id from ab_new n);

select is(
  (select count(*)::int from ab_new),
  1,
  'exactly one absence is created: rider2 (TS always emits it; the Sunday one needs a Sunday before the last 3 dates)'
);

select is(
  (select jsonb_build_array(n.employee_id, n."from", n."to", n.created_by, n.created_at = seed.at(n."from", '06:30')::timestamptz(3)) from ab_new n),
  jsonb_build_array(seed.scoped_id(1, 4), (select h.day from ab_hook_today h), (select h.day + 1 from ab_hook_today h), seed.scoped_id(1, 1), true),
  'the absence is SEED_ACTOR.rider2 from today to today + 1 (addDays(today, 1)), created by SEED_ACTOR.owner at 06:30 Manila of its first day (clamped to run time like seed.at, stored at the column''s ms precision)'
);

select is(
  (select array_agg(ca.customer_id order by ca.customer_id) from ab_new_coverage ca),
  (select array_agg(d.id order by d.id) from ab_due d),
  'the coverage assignments cover exactly the rider2 customers whose next due date is null or on/before to (dueStatus(row, to) != not_due)'
);

select is(
  (
    select count(*)::int
    from ab_new_coverage ca
    where ca.covering_rider_id = seed.scoped_id(1, 4)
      or not exists (select 1 from public.employee_roles er where er.employee_id = ca.covering_rider_id and er.role = 'rider')
      or not exists (select 1 from public.employees e where e.id = ca.covering_rider_id and e.active)
  ),
  0,
  'every covering rider is an active rider other than the absent one'
);

select is(
  (select count(*)::int from ab_new_coverage ca join public.customers c on c.id = ca.customer_id where c.rider_id is distinct from seed.scoped_id(1, 4)),
  0,
  'every covered customer belongs to the absent rider'
);

create temp table ab_pre_direct as
select a.id from public.absences a;

select lives_ok(
  $$select seed.hook_absences_after(
    array(select g::date from generate_series(date '2030-06-02', date '2030-06-13', interval '1 day') as g),
    date '2030-06-13'
  )$$,
  'hook after with two Sundays before the last 3 dates (2030-06-02 and 2030-06-09) and today 2030-06-13 runs'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(a.employee_id, a."from", a."to", a.created_by) order by a."from")
    from public.absences a
    where a.id not in (select p.id from ab_pre_direct p)
  ),
  jsonb_build_array(
    jsonb_build_array(seed.scoped_id(1, 3), date '2030-06-09', date '2030-06-09', seed.scoped_id(1, 1)),
    jsonb_build_array(seed.scoped_id(1, 4), date '2030-06-13', date '2030-06-14', seed.scoped_id(1, 1))
  ),
  'dates.slice(0, -3).findLast(isSunday) picks 2030-06-09 (not 2030-06-02): rider1 absent that Sunday, then rider2 from today to today + 1'
);

select is(
  (
    select jsonb_build_array(
      count(*)::int = (select count(*)::int from public.customers c where c.rider_id = seed.scoped_id(1, 3)),
      array_agg(distinct ca.covering_rider_id)
    )
    from public.coverage_assignments ca
    join public.absences a on a.id = ca.absence_id
    where a.employee_id = seed.scoped_id(1, 3) and a."from" = date '2030-06-09'
  ),
  jsonb_build_array(
    true,
    (
      select jsonb_agg(o.employee_id order by o.employee_id)
      from public.employee_roles o
      join public.employee_roles r on r.employee_id = o.employee_id and r.role = 'rider'
      join public.employees e on e.id = o.employee_id and e.active
      where o.role = 'owner'
    )
  ),
  'on Sunday 2030-06-09 every seeded rider rests (rest_weekday 0) so only the owners holding the rider role (no Sunday rest day: the scope''s owner and the hosted one) cover all of rider1''s due customers'
);

select lives_ok(
  $$select seed.hook_absences_after(
    array(select g::date from generate_series(date '2030-06-05', date '2030-06-09', interval '1 day') as g),
    date '2030-06-20'
  )$$,
  'hook after where the only Sunday (2030-06-09) is among the last 3 dates runs: no Sunday absence, so no overlap with the earlier rider1 absence'
);

select is(
  (select count(*)::int from public.absences a where a.employee_id = seed.scoped_id(1, 3) and a."from" in (date '2030-06-02', date '2030-06-09')),
  1,
  'a Sunday inside the last 3 dates is skipped: rider1 still has the single 2030-06-09 absence and none on 2030-06-02'
);

select is(
  (select count(*)::int from public.absences a where a.employee_id = seed.scoped_id(1, 4) and a."from" = date '2030-06-20' and a."to" = date '2030-06-21'),
  1,
  'rider2 is absent from today (2030-06-20) to today + 1 on every run'
);

select set_config('wrs.now', '2030-06-09T00:00:00.000Z', true);

create temp table ab_people (
  label text primary key,
  first_name text not null,
  last_name text not null,
  is_active boolean not null,
  roles public.role[] not null,
  username text not null
);

insert into ab_people (label, first_name, last_name, is_active, roles, username)
values
  ('owner', 'Olive', 'Tester', true, '{owner}', 'abt_owner_' || substr(md5(random()::text), 1, 8)),
  ('cashier', 'Cass', 'Tester', true, '{cashier}', 'abt_cashier_' || substr(md5(random()::text), 1, 8)),
  ('gate', 'Wade', 'Tester', true, '{washer}', 'abt_gate_' || substr(md5(random()::text), 1, 8)),
  ('abe', 'Abe', 'Zimmer', true, '{rider}', 'abt_abe_' || substr(md5(random()::text), 1, 8)),
  ('ben', 'Ben', 'Anders', true, '{rider}', 'abt_ben_' || substr(md5(random()::text), 1, 8)),
  ('cleo', 'Cleo', 'Anders', true, '{rider}', 'abt_cleo_' || substr(md5(random()::text), 1, 8)),
  ('dax', 'Dax', 'Baker', true, '{rider}', 'abt_dax_' || substr(md5(random()::text), 1, 8)),
  ('eli', 'Eli', 'Anders', false, '{rider}', 'abt_eli_' || substr(md5(random()::text), 1, 8)),
  ('fay', 'Fay', 'Anders', true, '{washer}', 'abt_fay_' || substr(md5(random()::text), 1, 8)),
  ('gus', 'Gus', 'Anders', true, '{rider}', 'abt_gus_' || substr(md5(random()::text), 1, 8)),
  ('hal', 'Hal', 'Anders', true, '{rider}', 'abt_hal_' || substr(md5(random()::text), 1, 8)),
  ('ira', 'Ira', 'Anders', true, '{rider}', 'abt_ira_' || substr(md5(random()::text), 1, 8));

do $$
declare
  person record;
begin
  for person in select p.label, p.username from ab_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, active, hire_date, first_name, last_name)
select pg_temp.cid(p.label), p.username, p.is_active, date '2029-01-05', p.first_name, p.last_name
from ab_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), r.role
from ab_people p
cross join lateral unnest(p.roles) as r (role);

update public.employees
set active = false
where id in (select er.employee_id from public.employee_roles er where er.role = 'rider')
  and id not in (select pg_temp.cid(p.label) from ab_people p);

insert into public.settings (key, value, effective_from)
values ('pto.daysPerYear', '10'::jsonb, '2029-01-01T00:00:00.000Z');

insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, rest_weekday, effective_from, effective_to)
values
  (pg_temp.cid('plan_abe'), pg_temp.cid('abe'), 'daily', 'per_day', 55000, 2, '2030-01-01', null),
  (pg_temp.cid('plan_ben'), pg_temp.cid('ben'), 'daily', 'per_day', 55000, 0, '2030-01-01', null),
  (pg_temp.cid('plan_gus'), pg_temp.cid('gus'), 'daily', 'per_day', 55000, 1, '2030-01-01', null),
  (pg_temp.cid('plan_dax'), pg_temp.cid('dax'), 'daily', 'per_day', 55000, 1, '2030-01-01', '2030-06-09');

insert into public.absences (id, employee_id, "from", "to", created_by, created_at, updated_at)
values
  (pg_temp.cid('abs_hal'), pg_temp.cid('hal'), '2030-06-08', '2030-06-10', pg_temp.cid('owner'), '2030-06-01T00:00:00.000Z', '2030-06-01T00:00:00.000Z'),
  (pg_temp.cid('abs_ira'), pg_temp.cid('ira'), '2030-06-13', '2030-06-14', pg_temp.cid('owner'), '2030-06-01T00:00:00.000Z', '2030-06-01T00:00:00.000Z');

insert into public.trips (id, rider_id, created_by, loaded_at)
values (pg_temp.cid('trip'), pg_temp.cid('abe'), pg_temp.cid('owner'), '2030-05-01T00:00:00.000Z');

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status, delivery_interval_days, credit_enabled, credit_limit, deposit_waived, created_at, updated_at)
values
  (pg_temp.cu(1), 'Ann', 'Cust', pg_temp.tok('phone') || '-1', 'Purok 1', pg_temp.cid('abe'), 'active', 3, false, null, false, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cu(2), 'Bea', 'Cust', pg_temp.tok('phone') || '-2', 'Purok 2', pg_temp.cid('abe'), 'active', null, false, null, false, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cu(3), 'Cy', 'Cust', pg_temp.tok('phone') || '-3', 'Purok 3', pg_temp.cid('abe'), 'active', 3, false, null, false, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cu(4), 'Dee', 'Cust', pg_temp.tok('phone') || '-4', 'Purok 4', pg_temp.cid('abe'), 'active', 3, false, null, false, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cu(5), 'Eve', 'Cust', pg_temp.tok('phone') || '-5', 'Purok 5', pg_temp.cid('ben'), 'active', 3, false, null, false, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cu(6), 'Fil', 'Cust', pg_temp.tok('phone') || '-6', 'Purok 6', pg_temp.cid('abe'), 'pending', null, false, null, false, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cu(7), 'Gil', 'Cust', pg_temp.tok('phone') || '-7', 'Purok 7', pg_temp.cid('abe'), 'active', null, false, null, false, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z');

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at, voided_at)
values
  (pg_temp.cid('d1'), pg_temp.cid('trip'), pg_temp.cu(1), 100, 'cash', '2030-06-01T02:00:00.000Z', null),
  (pg_temp.cid('d3'), pg_temp.cid('trip'), pg_temp.cu(3), 100, 'cash', '2030-06-08T16:30:00.000Z', null),
  (pg_temp.cid('d4'), pg_temp.cid('trip'), pg_temp.cu(4), 100, 'cash', '2030-06-09T16:30:00.000Z', null),
  (pg_temp.cid('d7'), pg_temp.cid('trip'), pg_temp.cu(7), 100, 'cash', '2030-06-11T02:00:00.000Z', '2030-06-11T03:00:00.000Z');

select is(
  array[extract(dow from date '2030-06-09')::int, extract(dow from date '2030-06-10')::int, extract(dow from date '2030-06-11')::int],
  array[0, 1, 2],
  'fixture: 2030-06-09 is a Sunday, 06-10 a Monday, 06-11 a Tuesday (2030-01-01 is a Tuesday, +159 days = 22 weeks + 5 days -> Sunday)'
);

select is(
  array[
    (select provolatile::text from pg_proc where oid = 'app.preview_absence(jsonb)'::regprocedure),
    (select provolatile::text from pg_proc where oid = 'api.preview_absence(jsonb)'::regprocedure),
    (select provolatile::text from pg_proc where oid = 'app.create_absence(jsonb)'::regprocedure),
    (select provolatile::text from pg_proc where oid = 'api.create_absence(jsonb)'::regprocedure)
  ],
  array['s', 's', 'v', 'v'],
  'preview_absence is stable and create_absence volatile, in both the app function and the api wrapper'
);

select is(
  array[
    (select prosecdef from pg_proc where oid = 'app.preview_absence(jsonb)'::regprocedure),
    (select prosecdef from pg_proc where oid = 'app.create_absence(jsonb)'::regprocedure),
    (select prosecdef from pg_proc where oid = 'api.preview_absence(jsonb)'::regprocedure),
    (select prosecdef from pg_proc where oid = 'api.create_absence(jsonb)'::regprocedure)
  ],
  array[true, true, false, false],
  'the app functions are security definer, the api wrappers security invoker'
);

select is(
  (
    select count(*)::int
    from pg_proc p
    where p.oid in (
      'app.absence_input(jsonb,boolean)'::regprocedure,
      'app.covering_riders(uuid,date,date)'::regprocedure,
      'app.preview_absence(jsonb)'::regprocedure,
      'app.create_absence(jsonb)'::regprocedure,
      'api.preview_absence(jsonb)'::regprocedure,
      'api.create_absence(jsonb)'::regprocedure
    )
      and p.proconfig is not distinct from array['search_path=""']
  ),
  6,
  'every new function pins search_path to the empty string'
);

select is(
  array[
    has_function_privilege('authenticated', 'app.preview_absence(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.create_absence(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.preview_absence(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.create_absence(jsonb)', 'execute'),
    has_function_privilege('anon', 'app.preview_absence(jsonb)', 'execute'),
    has_function_privilege('anon', 'app.create_absence(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.preview_absence(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.create_absence(jsonb)', 'execute')
  ],
  array[true, true, true, true, false, false, false, false],
  'only authenticated may execute the two entry points and their wrappers'
);

select is(
  array[
    has_function_privilege('authenticated', 'app.absence_input(jsonb,boolean)', 'execute'),
    has_function_privilege('authenticated', 'app.covering_riders(uuid,date,date)', 'execute'),
    has_function_privilege('anon', 'app.absence_input(jsonb,boolean)', 'execute'),
    has_function_privilege('anon', 'app.covering_riders(uuid,date,date)', 'execute')
  ],
  array[false, false, false, false],
  'the internal helpers carry no grant'
);

select is(
  pg_temp.preview('cashier', 'cashier', '[]'::jsonb),
  pg_temp.forbidden(),
  'preview_absence: the cashier role is forbidden (route roles ["owner"]) before the body is read'
);

select is(
  pg_temp.preview('gate', 'washer', '[]'::jsonb),
  pg_temp.forbidden(),
  'preview_absence: the washer role is forbidden'
);

select is(
  pg_temp.preview('cashier', 'owner', '[]'::jsonb),
  pg_temp.not_held(),
  'preview_absence: acting as a role the caller does not hold is role_not_held'
);

select is(
  pg_temp.preview('owner', null, '[]'::jsonb),
  pg_temp.not_held(),
  'preview_absence: no active-role header is role_not_held'
);

select is(
  pg_temp.preview('anon', null, '[]'::jsonb),
  jsonb_build_object('error', '42501'),
  'preview_absence: anon has no execute privilege (42501)'
);

select is(
  pg_temp.create_absence('cashier', 'cashier', '[]'::jsonb),
  pg_temp.forbidden(),
  'create_absence: the cashier role is forbidden before the body is read'
);

select is(
  pg_temp.create_absence('cashier', 'owner', '[]'::jsonb),
  pg_temp.not_held(),
  'create_absence: acting as a role the caller does not hold is role_not_held'
);

select is(
  pg_temp.create_absence('anon', null, '[]'::jsonb),
  jsonb_build_object('error', '42501'),
  'create_absence: anon has no execute privilege (42501)'
);

select is(
  pg_temp.preview('owner', 'owner', '[]'::jsonb),
  pg_temp.invalid('body'),
  'preview_absence: a non-object body is a validation error on body'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('from', '2030-06-10', 'to', '2030-06-12')),
  pg_temp.invalid('employeeId'),
  'preview_absence: a missing employeeId is a validation error on employeeId (zod field order: employeeId first)'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('employeeId', 'not-a-uuid', 'from', '2030-06-10', 'to', '2030-06-12')),
  pg_temp.invalid('employeeId'),
  'preview_absence: a non-uuid employeeId is a validation error on employeeId'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-02-30', '2030-06-12')),
  pg_temp.invalid('from'),
  'preview_absence: 2030-02-30 is not a real date, validation error on from'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('employeeId', pg_temp.cid('abe'), 'from', 20300610, 'to', '2030-06-12')),
  pg_temp.invalid('from'),
  'preview_absence: a numeric from is a validation error on from'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-6-12')),
  pg_temp.invalid('to'),
  'preview_absence: 2030-6-12 is not an ISO date, validation error on to'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-06-12', '2030-06-10')),
  pg_temp.err(422, 'validation', 'The absence must end on or after its first day.', jsonb_build_object('field', 'to')),
  'preview_absence: from after to is 422 validation on to'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('employeeId', gen_random_uuid(), 'from', '2030-06-10', 'to', '2030-06-12')),
  pg_temp.err(422, 'reference.not_found', 'Employee not found.', jsonb_build_object('field', 'employeeId')),
  'preview_absence: an unknown employee is 422 reference.not_found on employeeId'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12')),
  jsonb_build_object(
    'assignments', jsonb_build_array(
      pg_temp.assign(1, 'Ann Cust', 'ben', 'Ben Anders'),
      pg_temp.assign(2, 'Bea Cust', 'cleo', 'Cleo Anders'),
      pg_temp.assign(3, 'Cy Cust', 'ira', 'Ira Anders'),
      pg_temp.assign(6, 'Fil Cust', 'dax', 'Dax Baker'),
      pg_temp.assign(7, 'Gil Cust', 'ben', 'Ben Anders')
    ),
    'riders', jsonb_build_array(
      pg_temp.option('ben', 'Ben Anders'),
      pg_temp.option('cleo', 'Cleo Anders'),
      pg_temp.option('ira', 'Ira Anders'),
      pg_temp.option('dax', 'Dax Baker')
    )
  ),
  'preview 06-10..06-12 (Mon): due = Ann (next due 06-04 overdue), Bea (never delivered), Cy (06-09 + 3 = 06-12 = to, due), Fil (pending, never delivered), Gil (only a voided delivery); Dee (06-10 + 3 = 06-13) is not due and Eve is Ben''s; riders by last then first name, excluding Hal (absent 06-08..06-10 overlaps on 06-10), Gus (rests Monday), Eli (inactive), Fay (washer), Abe (the absent one) while Dax''s expired Monday-rest plan and Ira''s 06-13 absence do not exclude; customer i takes rider i mod 4, so Gil wraps to Ben'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-06-09', '2030-06-10')),
  jsonb_build_object(
    'assignments', jsonb_build_array(
      pg_temp.assign(1, 'Ann Cust', 'cleo', 'Cleo Anders'),
      pg_temp.assign(2, 'Bea Cust', 'gus', 'Gus Anders'),
      pg_temp.assign(6, 'Fil Cust', 'ira', 'Ira Anders'),
      pg_temp.assign(7, 'Gil Cust', 'dax', 'Dax Baker')
    ),
    'riders', jsonb_build_array(
      pg_temp.option('cleo', 'Cleo Anders'),
      pg_temp.option('gus', 'Gus Anders'),
      pg_temp.option('ira', 'Ira Anders'),
      pg_temp.option('dax', 'Dax Baker')
    )
  ),
  'preview 06-09 (Sun)..06-10: dueStatus is read at to = 06-10 so Cy (due 06-12) drops out; the rest day is read on from only, so Ben (rests Sunday) is out and Gus (rests Monday) is in; Hal is out (absent 06-08..06-10) and Dax''s plan ending 06-09 still applies on 06-09 but rests Monday'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-06-11', '2030-06-12')),
  jsonb_build_object(
    'assignments', jsonb_build_array(
      pg_temp.assign(1, 'Ann Cust', 'ben', 'Ben Anders'),
      pg_temp.assign(2, 'Bea Cust', 'cleo', 'Cleo Anders'),
      pg_temp.assign(3, 'Cy Cust', 'gus', 'Gus Anders'),
      pg_temp.assign(6, 'Fil Cust', 'hal', 'Hal Anders'),
      pg_temp.assign(7, 'Gil Cust', 'ira', 'Ira Anders')
    ),
    'riders', jsonb_build_array(
      pg_temp.option('ben', 'Ben Anders'),
      pg_temp.option('cleo', 'Cleo Anders'),
      pg_temp.option('gus', 'Gus Anders'),
      pg_temp.option('hal', 'Hal Anders'),
      pg_temp.option('ira', 'Ira Anders'),
      pg_temp.option('dax', 'Dax Baker')
    )
  ),
  'preview 06-11 (Tue)..06-12: Hal''s absence ends 06-10, the day before from, so he rides again; Gus and Ben work Tuesday; 5 customers over 6 riders in order'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('gus', '2030-06-10', '2030-06-12')),
  jsonb_build_object(
    'assignments', '[]'::jsonb,
    'riders', jsonb_build_array(
      pg_temp.option('ben', 'Ben Anders'),
      pg_temp.option('cleo', 'Cleo Anders'),
      pg_temp.option('ira', 'Ira Anders'),
      pg_temp.option('dax', 'Dax Baker'),
      pg_temp.option('abe', 'Abe Zimmer')
    )
  ),
  'preview for a rider with no customers: empty assignments, riders still listed (Abe works Monday, his rest day is Tuesday)'
);

select ok(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12'))::text not like '%+00:00%',
  'preview output has no +00:00 timestamps'
);

select is(
  (select count(*)::int from public.absences a where a.employee_id = pg_temp.cid('abe')),
  0,
  'previews write nothing'
);

select is(
  pg_temp.create_absence('owner', 'owner', jsonb_build_object('from', '2030-06-10', 'to', '2030-06-12', 'coverage', '[]'::jsonb)),
  pg_temp.invalid('employeeId'),
  'create_absence: a missing employeeId is a validation error on employeeId'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12')),
  pg_temp.invalid('coverage'),
  'create_absence: a missing coverage is a validation error on coverage'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', '{}'::jsonb)),
  pg_temp.invalid('coverage'),
  'create_absence: a non-array coverage is a validation error on coverage'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(jsonb_build_object('customerId', 'nope', 'coveringRiderId', pg_temp.cid('ben'))))),
  pg_temp.invalid('coverage'),
  'create_absence: a non-uuid customerId in coverage is a validation error on coverage'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(jsonb_build_object('customerId', pg_temp.cu(1))))),
  pg_temp.invalid('coverage'),
  'create_absence: a coverage entry without coveringRiderId is a validation error on coverage'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', '["x"]'::jsonb)),
  pg_temp.invalid('coverage'),
  'create_absence: a non-object coverage entry is a validation error on coverage'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-12', '2030-06-10', '[]'::jsonb)),
  pg_temp.err(422, 'validation', 'The absence must end on or after its first day.', jsonb_build_object('field', 'to')),
  'create_absence: from after to is 422 validation on to'
);

select is(
  pg_temp.create_absence('owner', 'owner', jsonb_build_object('employeeId', gen_random_uuid(), 'from', '2030-06-12', 'to', '2030-06-10', 'coverage', '[]'::jsonb)),
  pg_temp.err(422, 'validation', 'The absence must end on or after its first day.', jsonb_build_object('field', 'to')),
  'create_absence: the range check runs before the employee lookup'
);

select is(
  pg_temp.create_absence('owner', 'owner', jsonb_build_object('employeeId', gen_random_uuid(), 'from', '2030-06-10', 'to', '2030-06-12', 'coverage', '[]'::jsonb)),
  pg_temp.err(422, 'reference.not_found', 'Employee not found.', jsonb_build_object('field', 'employeeId')),
  'create_absence: an unknown employee is 422 reference.not_found on employeeId'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(pg_temp.cover(1, 'ben'), pg_temp.cover(1, 'cleo')))),
  pg_temp.err(422, 'validation', 'A customer can only be covered by one rider.', jsonb_build_object('field', 'coverage')),
  'create_absence: the same customer twice is 422 validation on coverage'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(pg_temp.cover(1, 'ben'), pg_temp.cover(5, 'cleo')))),
  pg_temp.err(
    422, 'reference.not_found', 'This customer isn''t assigned to the absent rider.',
    jsonb_build_object('field', 'coverage', 'customerId', pg_temp.cu(5))
  ),
  'create_absence: Eve belongs to Ben, so covering her for Abe is 422 reference.not_found with her id'
);

select is(
  pg_temp.create_absence(
    'owner', 'owner',
    pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(
      jsonb_build_object('customerId', 'ab5e0000-0000-4000-8000-0000000000ff', 'coveringRiderId', pg_temp.cid('ben')),
      pg_temp.cover(5, 'cleo')
    ))
  ),
  pg_temp.err(
    422, 'reference.not_found', 'This customer isn''t assigned to the absent rider.',
    jsonb_build_object('field', 'coverage', 'customerId', 'ab5e0000-0000-4000-8000-0000000000ff')
  ),
  'create_absence: the first unassigned customer in coverage order is reported (a customer that does not exist, before Eve)'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(pg_temp.cover(1, 'gus')))),
  pg_temp.err(
    422, 'reference.not_found', 'The selected rider can''t cover that day.',
    jsonb_build_object('field', 'coverage', 'coveringRiderId', pg_temp.cid('gus'))
  ),
  'create_absence: Gus rests on Monday 06-10 so he cannot cover'
);

select is(
  pg_temp.create_absence(
    'owner', 'owner',
    pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(pg_temp.cover(1, 'ben'), pg_temp.cover(2, 'hal'), pg_temp.cover(3, 'gus')))
  ),
  pg_temp.err(
    422, 'reference.not_found', 'The selected rider can''t cover that day.',
    jsonb_build_object('field', 'coverage', 'coveringRiderId', pg_temp.cid('hal'))
  ),
  'create_absence: the first ineligible rider in coverage order is reported (Hal is absent 06-08..06-10, before Gus)'
);

select is(
  array[
    pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(pg_temp.cover(1, 'eli')))) ->> 'details',
    pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(pg_temp.cover(1, 'fay')))) ->> 'details',
    pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(pg_temp.cover(1, 'abe')))) ->> 'details'
  ],
  array[
    jsonb_build_object('field', 'coverage', 'coveringRiderId', pg_temp.cid('eli'))::text,
    jsonb_build_object('field', 'coverage', 'coveringRiderId', pg_temp.cid('fay'))::text,
    jsonb_build_object('field', 'coverage', 'coveringRiderId', pg_temp.cid('abe'))::text
  ],
  'create_absence: an inactive rider, a non-rider and the absent rider himself cannot cover'
);

select is(
  (
    select jsonb_build_array(
      (select count(*)::int from public.absences a where a.employee_id = pg_temp.cid('abe')),
      (select count(*)::int from public.coverage_assignments ca join public.customers c on c.id = ca.customer_id where c.rider_id = pg_temp.cid('abe'))
    )
  ),
  jsonb_build_array(0, 0),
  'every failed create wrote nothing'
);

create temp table ab_results (
  label text primary key,
  body jsonb
);

create function pg_temp.keep(label text, body jsonb)
returns jsonb
language sql
as $$
  insert into ab_results (label, body) values (keep.label, keep.body)
  on conflict (label) do update set body = excluded.body
  returning ab_results.body;
$$;

select pg_temp.keep(
  'first',
  pg_temp.create_absence(
    'owner', 'owner',
    pg_temp.body('abe', '2030-06-10', '2030-06-12', jsonb_build_array(
      pg_temp.cover(1, 'ben'), pg_temp.cover(2, 'cleo'), pg_temp.cover(3, 'ira'), pg_temp.cover(6, 'dax'), pg_temp.cover(7, 'ben')
    ))
  )
);

select is(
  (select r.body - 'id' from ab_results r where r.label = 'first'),
  jsonb_build_object(
    'employeeId', pg_temp.cid('abe'),
    'employeeName', 'Abe Zimmer',
    'from', '2030-06-10',
    'to', '2030-06-12',
    'days', 2,
    'createdByName', 'Olive Tester',
    'createdAt', '2030-06-09T00:00:00.000Z'
  ),
  'create_absence returns the absence: Mon 06-10 to Wed 06-12 is 3 days minus Abe''s Tuesday rest day = 2, created by the actor at wrs.now'
);

select ok(
  (select r.body::text not like '%+00:00%' from ab_results r where r.label = 'first'),
  'create_absence output has no +00:00 timestamps'
);

select is(
  (select jsonb_build_array(a.employee_id, a."from", a."to", a.created_by, a.created_at) from public.absences a where a.id = ((select r.body ->> 'id' from ab_results r where r.label = 'first'))::uuid),
  jsonb_build_array(pg_temp.cid('abe'), date '2030-06-10', date '2030-06-12', pg_temp.cid('owner'), '2030-06-09T00:00:00.000Z'::timestamptz),
  'the absences row is stored with the actor as created_by and created_at = wrs.now'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(ca.customer_id, ca.covering_rider_id) order by ca.customer_id)
    from public.coverage_assignments ca
    where ca.absence_id = ((select r.body ->> 'id' from ab_results r where r.label = 'first'))::uuid
  ),
  jsonb_build_array(
    jsonb_build_array(pg_temp.cu(1), pg_temp.cid('ben')),
    jsonb_build_array(pg_temp.cu(2), pg_temp.cid('cleo')),
    jsonb_build_array(pg_temp.cu(3), pg_temp.cid('ira')),
    jsonb_build_array(pg_temp.cu(6), pg_temp.cid('dax')),
    jsonb_build_array(pg_temp.cu(7), pg_temp.cid('ben'))
  ),
  'one coverage_assignments row per coverage entry'
);

select is(
  (
    select (pg_temp.rpc('owner', 'owner', format('select api.get_employee(%L::uuid)', pg_temp.cid('abe'))) -> 'absences' -> 0)
  ),
  (select r.body from ab_results r where r.label = 'first'),
  'the returned absence is the one get_employee lists for Abe'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-12', '2030-06-14', '[]'::jsonb)),
  pg_temp.err(
    409, 'conflict', 'This employee is already absent on some of these days.',
    jsonb_build_object('absenceId', (select r.body ->> 'id' from ab_results r where r.label = 'first'), 'from', '2030-06-10', 'to', '2030-06-12')
  ),
  'create_absence: 06-12..06-14 touches the existing 06-10..06-12 on 06-12, 409 conflict with the existing absence'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-08', '2030-06-10', '[]'::jsonb)) ->> 'error',
  'conflict',
  'create_absence: 06-08..06-10 touches the existing absence on 06-10, 409 conflict'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-10', '[]'::jsonb)) ->> 'error',
  'conflict',
  'create_absence: a day inside the existing absence is a 409 conflict'
);

select is(
  (pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-13', '2030-06-14', '[]'::jsonb)) - 'id'),
  jsonb_build_object(
    'employeeId', pg_temp.cid('abe'),
    'employeeName', 'Abe Zimmer',
    'from', '2030-06-13',
    'to', '2030-06-14',
    'days', 2,
    'createdByName', 'Olive Tester',
    'createdAt', '2030-06-09T00:00:00.000Z'
  ),
  'create_absence: 06-13..06-14 starts the day after the existing absence ends, so it is allowed; Thu + Fri = 2 days and empty coverage is fine'
);

select is(
  (pg_temp.create_absence('owner', 'owner', pg_temp.body('abe', '2030-06-09', '2030-06-09', '[]'::jsonb)) - 'id'),
  jsonb_build_object(
    'employeeId', pg_temp.cid('abe'),
    'employeeName', 'Abe Zimmer',
    'from', '2030-06-09',
    'to', '2030-06-09',
    'days', 1,
    'createdByName', 'Olive Tester',
    'createdAt', '2030-06-09T00:00:00.000Z'
  ),
  'create_absence: 06-09 ends the day before the existing absence starts, so it is allowed; one Sunday = 1 day'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(a."from", a."to") order by a."from")
    from public.absences a
    where a.employee_id = pg_temp.cid('abe')
  ),
  jsonb_build_array(
    jsonb_build_array(date '2030-06-09', date '2030-06-09'),
    jsonb_build_array(date '2030-06-10', date '2030-06-12'),
    jsonb_build_array(date '2030-06-13', date '2030-06-14')
  ),
  'three absences exist for Abe; the empty-coverage ones added no coverage rows'
);

select is(
  (select count(*)::int from public.coverage_assignments ca join public.customers c on c.id = ca.customer_id where c.rider_id = pg_temp.cid('abe')),
  5,
  'only the first absence carries coverage rows (5)'
);

update public.employees
set active = false
where id in (select er.employee_id from public.employee_roles er where er.role = 'rider');

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('abe', '2030-06-10', '2030-06-12')),
  pg_temp.err(409, 'conflict', 'No other rider is working that day.', jsonb_build_object('customers', 5)),
  'preview_absence: five customers due and no rider free is 409 conflict with the customer count'
);

select is(
  pg_temp.preview('owner', 'owner', pg_temp.body('cleo', '2030-06-10', '2030-06-12')),
  jsonb_build_object('assignments', '[]'::jsonb, 'riders', '[]'::jsonb),
  'preview_absence: no customers and no riders is an empty proposal, not a conflict'
);

select is(
  pg_temp.create_absence('owner', 'owner', pg_temp.body('cleo', '2030-06-20', '2030-06-21', jsonb_build_array(pg_temp.cover(1, 'ben')))),
  pg_temp.err(
    422, 'reference.not_found', 'This customer isn''t assigned to the absent rider.',
    jsonb_build_object('field', 'coverage', 'customerId', pg_temp.cu(1))
  ),
  'create_absence: the customer check runs before the rider check (Cleo owns no customers, so Ann is reported even though Ben is inactive)'
);

select * from finish();
rollback;
