begin;
create extension if not exists pgtap with schema extensions;

select plan(73);

create temp table ert_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into ert_ids (label) values (cid.label) on conflict do nothing;
  select i.id from ert_ids i where i.label = cid.label;
$$;

create temp table ert_tokens (
  label text primary key,
  value text not null
);

insert into ert_tokens (label, value)
values
  ('last', 'ert' || substr(md5(random()::text), 1, 10)),
  ('phone', 'erp' || substr(md5(random()::text), 1, 10)),
  ('user', 'eru' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok(label text)
returns text
language sql
stable
as $$
  select t.value from ert_tokens t where t.label = tok.label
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
    perform pg_temp.as_employee(pg_temp.cid(persona), workspace);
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

create function pg_temp.sql(statement text)
returns jsonb
language sql
as $$
  select pg_temp.rpc('postgres', null, sql.statement)
$$;

create function pg_temp.list(persona text, workspace text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(list.persona, list.workspace, format('select api.list_employees(%L::jsonb)', list.query))
$$;

create function pg_temp.list_q(persona text, workspace text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.list(list_q.persona, list_q.workspace, jsonb_build_object('q', pg_temp.tok('last')) || list_q.query)
$$;

create function pg_temp.options(persona text, workspace text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(options.persona, options.workspace, format('select api.list_employee_options(%L::jsonb)', options.query))
$$;

create function pg_temp.get(persona text, workspace text, employee_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.rpc(get.persona, get.workspace, format('select api.get_employee(%L::uuid)', get.employee_id))
$$;

create function pg_temp.ids(body jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg((item ->> 'id')::uuid order by n), '{}')
  from jsonb_array_elements(body -> 'items') with ordinality as e (item, n)
$$;

create function pg_temp.ids_of(arr jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg((item ->> 'id')::uuid order by n), '{}')
  from jsonb_array_elements(arr) with ordinality as e (item, n)
$$;

create function pg_temp.mine_ids(arr jsonb)
returns uuid[]
language sql
as $$
  select coalesce(array_agg((item ->> 'id')::uuid order by n), '{}')
  from jsonb_array_elements(arr) with ordinality as e (item, n)
  where item ->> 'name' like '% ' || pg_temp.tok('last')
$$;

create function pg_temp.twin_lo()
returns uuid
language sql
as $$
  select least(pg_temp.cid('twin_a'), pg_temp.cid('twin_b'))
$$;

create function pg_temp.twin_hi()
returns uuid
language sql
as $$
  select greatest(pg_temp.cid('twin_a'), pg_temp.cid('twin_b'))
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'validation', 'status', 400, 'message', 'Some fields are invalid.', 'details', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.forbidden()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'auth.role_forbidden', 'status', 403, 'message', 'Your role can''t do this.')
$$;

create function pg_temp.not_held()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.')
$$;

create function pg_temp.not_found()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Not found.')
$$;

create temp table ert_people (
  label text primary key,
  first_name text not null,
  last_name text not null,
  phone text,
  is_active boolean not null,
  hire_date date not null,
  roles public.role[] not null,
  username text not null
);

insert into ert_people (label, first_name, last_name, phone, is_active, hire_date, roles, username)
values
  ('owner', 'Olive', 'Tester', null, true, date '2026-01-05', '{owner}', 'ert_owner_' || substr(md5(random()::text), 1, 8)),
  ('cashier', 'Cass', 'Tester', null, true, date '2026-01-05', '{cashier}', 'ert_cashier_' || substr(md5(random()::text), 1, 8)),
  ('gate', 'Wade', 'Tester', null, true, date '2026-01-05', '{washer}', 'ert_gate_' || substr(md5(random()::text), 1, 8)),
  ('nell', 'Nell', pg_temp.tok('last'), pg_temp.tok('last') || '-n', true, date '2030-01-10', '{washer,rider}', 'ert_nell_' || substr(md5(random()::text), 1, 8)),
  ('nora', 'Ñora', pg_temp.tok('last'), null, true, date '2030-01-10', '{rider}', 'ert_nora_' || substr(md5(random()::text), 1, 8)),
  ('pat', 'Pat', pg_temp.tok('last'), null, true, date '2030-03-15', '{rider}', 'ert_pat_' || substr(md5(random()::text), 1, 8)),
  ('quinn', 'Quinn', pg_temp.tok('last'), null, true, date '2028-05-20', '{washer}', 'ert_quinn_' || substr(md5(random()::text), 1, 8)),
  ('rae', 'Rae', pg_temp.tok('last'), null, true, date '2030-07-10', '{helper}', 'ert_rae_' || pg_temp.tok('user')),
  ('sam', 'Sam', pg_temp.tok('last'), pg_temp.tok('phone'), false, date '2020-01-01', '{cashier}', 'ert_sam_' || substr(md5(random()::text), 1, 8)),
  ('twin_a', 'Twin', pg_temp.tok('last'), null, true, date '2030-01-01', '{rider}', 'ert_twin_a_' || substr(md5(random()::text), 1, 8)),
  ('twin_b', 'Twin', pg_temp.tok('last'), null, true, date '2030-01-01', '{rider}', 'ert_twin_b_' || substr(md5(random()::text), 1, 8)),
  ('uma', 'Uma', pg_temp.tok('last'), null, false, date '2030-01-01', '{rider}', 'ert_uma_' || substr(md5(random()::text), 1, 8));

do $$
declare
  person record;
begin
  for person in select p.label, p.username from ert_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, phone, active, hire_date, first_name, last_name, role_id, created_at, updated_at)
select pg_temp.cid(p.label), p.username, p.phone, p.is_active, p.hire_date, p.first_name, p.last_name, pg_temp.role_id_for(variadic p.roles), '2030-01-02T03:04:05.678Z', '2030-02-03T04:05:06.789Z'
from ert_people p;

select pg_temp.give_roles(pg_temp.cid(p.label), variadic p.roles)
from ert_people p
where cardinality(p.roles) > 1;

insert into public.settings (key, value, effective_from)
values
  ('pto.daysPerYear', '10'::jsonb, '2029-01-01T00:00:00.000Z'),
  ('pto.daysPerYear', '12'::jsonb, '2030-01-01T00:00:00.000Z'),
  ('pto.daysPerYear', '99'::jsonb, '2030-09-01T00:00:00.000Z');

insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, quota, incentive_per_container, deduction_cap_pct, effective_from, effective_to, rest_weekday, pto_days_override, max_loan_amount_override, created_at, updated_at)
values
  (pg_temp.cid('plan_a'), pg_temp.cid('pat'), 'daily', 'per_day', 55000, null, null, null, '2030-01-01', '2030-06-09', 0, null, null, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cid('plan_b'), pg_temp.cid('pat'), 'weekly', 'per_period', 55000, 100, 500, 12.5, '2030-06-10', null, 6, 6, 30000, '2030-06-10T01:02:03.004Z', '2030-06-11T02:03:04.005Z'),
  (pg_temp.cid('plan_c'), pg_temp.cid('rae'), 'monthly', 'per_period', 40000, null, null, null, '2030-01-01', null, null, 7, null, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cid('plan_d'), pg_temp.cid('sam'), 'monthly', 'per_period', 45000, null, null, null, '2020-01-01', null, 3, 0, null, '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z');

insert into public.absences (id, employee_id, "from", "to", created_by, created_at, updated_at)
values
  (pg_temp.cid('abs1'), pg_temp.cid('pat'), '2030-06-07', '2030-06-11', pg_temp.cid('owner'), '2030-06-12T00:00:00.000Z', '2030-06-12T00:00:00.000Z'),
  (pg_temp.cid('abs2'), pg_temp.cid('pat'), '2030-06-13', '2030-06-16', pg_temp.cid('owner'), '2030-06-12T01:00:00.000Z', '2030-06-12T01:00:00.000Z'),
  (pg_temp.cid('abs3'), pg_temp.cid('pat'), '2029-12-30', '2030-01-02', pg_temp.cid('owner'), '2029-12-01T00:00:00.000Z', '2029-12-01T00:00:00.000Z'),
  (pg_temp.cid('abs4'), pg_temp.cid('pat'), '2031-01-02', '2031-01-03', pg_temp.cid('owner'), '2030-06-12T02:00:00.000Z', '2030-06-12T02:00:00.000Z'),
  (pg_temp.cid('abs5'), pg_temp.cid('rae'), '2030-07-15', '2030-07-16', pg_temp.cid('owner'), '2030-06-12T03:00:00.000Z', '2030-06-12T03:00:00.000Z');

insert into public.trips (id, rider_id, created_by, status, loaded_at)
values
  (pg_temp.cid('trip_open'), pg_temp.cid('nell'), pg_temp.cid('owner'), 'open', '2030-06-15T00:00:00.000Z'),
  (pg_temp.cid('trip_returning'), pg_temp.cid('nora'), pg_temp.cid('owner'), 'returning', '2030-06-15T00:00:00.000Z'),
  (pg_temp.cid('trip_returned'), pg_temp.cid('pat'), pg_temp.cid('owner'), 'returned', '2030-06-15T00:00:00.000Z');

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  (select relname || ':' || array_to_string(reloptions, ',') from pg_class where oid = 'app.employee_v'::regclass),
  'employee_v:security_invoker=true',
  'employee_v is security_invoker'
);

select is(
  (select relname || ':' || array_to_string(reloptions, ',') from pg_class where oid = 'app.pay_plan_v'::regclass),
  'pay_plan_v:security_invoker=true',
  'pay_plan_v is security_invoker'
);

select is(
  array[
    has_table_privilege('authenticated', 'app.employee_v', 'select'),
    has_table_privilege('authenticated', 'app.pay_plan_v', 'select'),
    has_table_privilege('anon', 'app.employee_v', 'select'),
    has_function_privilege('authenticated', 'app.to_employee(app.employee_v)', 'execute'),
    has_function_privilege('authenticated', 'app.to_pay_plan(app.pay_plan_v)', 'execute'),
    has_function_privilege('authenticated', 'app.list_pay_plans(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.plan_in_effect(uuid, date)', 'execute'),
    has_function_privilege('authenticated', 'app.plan_on(app.pay_plan_v[], date)', 'execute'),
    has_function_privilege('authenticated', 'app.working_days(date, date, app.pay_plan_v[])', 'execute'),
    has_function_privilege('authenticated', 'app.pto_balance(uuid, integer)', 'execute'),
    has_function_privilege('authenticated', 'app.get_employee_detail(uuid)', 'execute'),
    has_function_privilege('anon', 'api.list_employees(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.list_employee_options(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.get_employee(uuid)', 'execute')
  ],
  array[false, false, false, false, false, false, false, false, false, false, false, false, false, false],
  'grants: views and internal helpers closed to anon/authenticated; wrappers closed to anon'
);

select is(
  array[
    has_function_privilege('authenticated', 'api.list_employees(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.list_employee_options(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.get_employee(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.list_employees(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.list_employee_options(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.get_employee(uuid)', 'execute')
  ],
  array[true, true, true, true, true, true],
  'grants: authenticated executes the 3 wrappers and the app functions they call'
);

select is(
  (
    select array_agg(n.nspname || '.' || p.proname || ':' || p.prosecdef::text || ':' || p.provolatile::text order by n.nspname, p.proname)
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (
      ('app', 'get_employee'), ('app', 'list_employees'), ('app', 'list_employee_options'),
      ('api', 'get_employee'), ('api', 'list_employees'), ('api', 'list_employee_options'),
      ('app', 'get_employee_detail'), ('app', 'pto_balance'), ('app', 'plan_in_effect'), ('app', 'list_pay_plans'),
      ('app', 'working_days'), ('app', 'plan_on')
    )
  ),
  array[
    'api.get_employee:false:s', 'api.list_employee_options:false:s', 'api.list_employees:false:s',
    'app.get_employee:true:s', 'app.get_employee_detail:false:s', 'app.list_employee_options:true:s', 'app.list_employees:true:s',
    'app.list_pay_plans:false:s', 'app.plan_in_effect:false:s', 'app.plan_on:false:i', 'app.pto_balance:false:s', 'app.working_days:false:i'
  ],
  'definer only on the 3 gated app functions; wrappers invoker; reads stable, pure plan_on/working_days immutable'
);

select is(pg_temp.list_q('cashier', 'cashier', '{}'), pg_temp.forbidden(), 'list_employees: cashier active role -> 403 auth.role_forbidden');
select is(pg_temp.list_q('gate', 'owner', '{}'), pg_temp.not_held(), 'list_employees: washer claiming owner -> 403 auth.role_not_held');
select is(pg_temp.list_q('anon', null, '{}'), jsonb_build_object('error', '42501'), 'list_employees: anon -> 42501 (no execute)');
select is(pg_temp.options('gate', 'washer', '{}'), pg_temp.forbidden(), 'list_employee_options: washer -> 403 auth.role_forbidden');
select is(pg_temp.get('cashier', 'cashier', pg_temp.cid('pat')), pg_temp.forbidden(), 'get_employee: cashier -> 403 auth.role_forbidden');
select is(pg_temp.get('anon', null, pg_temp.cid('pat')), jsonb_build_object('error', '42501'), 'get_employee: anon -> 42501 (no execute)');

select is(
  pg_temp.ids(pg_temp.list_q('owner', 'owner', '{}')),
  array[pg_temp.cid('nell'), pg_temp.cid('nora'), pg_temp.cid('pat'), pg_temp.cid('quinn'), pg_temp.cid('rae'), pg_temp.cid('sam'), pg_temp.twin_lo(), pg_temp.twin_hi(), pg_temp.cid('uma')],
  'list_employees q=token: all 9 subjects ordered last_name, first_name (all equal last name) -> Nell, Ñora (ICU: N-e < Ñ-o < P), Pat, Quinn, Rae, Sam, Twin x2 by id, Uma'
);

select is(
  pg_temp.ids(pg_temp.list_q('owner', 'owner', '{"page": 2, "pageSize": 4}')),
  array[pg_temp.cid('rae'), pg_temp.cid('sam'), pg_temp.twin_lo(), pg_temp.twin_hi()],
  'list_employees page 2 size 4: skip (2-1)*4 = 4 -> ordered positions 5..8 = Rae, Sam, Twin lo, Twin hi'
);

select is(
  (select jsonb_build_object('total', r ->> 'total', 'page', r -> 'page', 'pageSize', r -> 'pageSize') from (select pg_temp.list_q('owner', 'owner', '{"page": 2, "pageSize": 4}') as r) x),
  jsonb_build_object('total', '9', 'page', 2, 'pageSize', 4),
  'list_employees page 2 size 4: total 9, page 2, pageSize 4'
);

select is(
  pg_temp.ids(pg_temp.list_q('owner', 'owner', '{"page": 3, "pageSize": 4}')),
  array[pg_temp.cid('uma')],
  'list_employees page 3 size 4: skip 8 -> only position 9 (Uma)'
);

select is(
  pg_temp.list_q('owner', 'owner', '{"page": 4, "pageSize": 4}'),
  jsonb_build_object('items', '[]'::jsonb, 'total', 9, 'page', 4, 'pageSize', 4),
  'list_employees page past the end: items [] (not null), total 9 kept'
);

select is(
  pg_temp.ids(pg_temp.list_q('owner', 'owner', '{"page": "2", "pageSize": "4"}')),
  array[pg_temp.cid('rae'), pg_temp.cid('sam'), pg_temp.twin_lo(), pg_temp.twin_hi()],
  'list_employees page and pageSize arrive as strings (querystring) and behave like numbers'
);

select is(
  pg_temp.ids(pg_temp.list_q('owner', 'owner', jsonb_build_object('roleId', pg_temp.builtin_role_id('rider')))),
  array[pg_temp.cid('nell'), pg_temp.cid('nora'), pg_temp.cid('pat'), pg_temp.twin_lo(), pg_temp.twin_hi(), pg_temp.cid('uma')],
  'list_employees roleId=rider (active=all default): Nell (rider role, washer grant), Ñora, Pat, Twin x2, Uma (inactive kept); Quinn washer, Rae helper, Sam cashier out'
);

select is(
  pg_temp.ids(pg_temp.list_q('owner', 'owner', '{"active": "inactive"}')),
  array[pg_temp.cid('sam'), pg_temp.cid('uma')],
  'list_employees active=inactive: Sam and Uma'
);

select is(
  (pg_temp.list_q('owner', 'owner', '{"active": "active"}') ->> 'total')::int,
  7,
  'list_employees active=active: 9 subjects - Sam - Uma = 7'
);

select is(
  (pg_temp.list_q('owner', 'owner', '{"active": "all"}') ->> 'total')::int,
  9,
  'list_employees active=all: no active filter, 9'
);

select is(
  pg_temp.ids(pg_temp.list_q('owner', 'owner', jsonb_build_object('roleId', pg_temp.builtin_role_id('washer'), 'active', 'active'))),
  array[pg_temp.cid('quinn')],
  'list_employees roleId=washer and active=active: Quinn only (Nell holds the rider role, washer is only a grant)'
);

select is(
  pg_temp.ids(pg_temp.list('owner', 'owner', jsonb_build_object('q', 'nora ' || pg_temp.tok('last')))),
  array[pg_temp.cid('nora')],
  'list_employees q "nora <token>" matches Ñora: case- and accent-insensitive on the full name "first last"'
);

select is(
  pg_temp.ids(pg_temp.list('owner', 'owner', jsonb_build_object('q', pg_temp.tok('phone')))),
  array[pg_temp.cid('sam')],
  'list_employees q matches the phone column (Sam only)'
);

select is(
  pg_temp.ids(pg_temp.list('owner', 'owner', jsonb_build_object('q', '  ' || upper(pg_temp.tok('user')) || '  '))),
  array[pg_temp.cid('rae')],
  'list_employees q is trimmed and matches the username column case-insensitively (Rae only)'
);

select is(
  (pg_temp.list('owner', 'owner', '{"q": "   "}') ->> 'total')::int,
  (pg_temp.list('owner', 'owner', '{}') ->> 'total')::int,
  'list_employees q of only spaces trims to empty = absent (same total as no q)'
);

select is(
  pg_temp.list('owner', 'owner', jsonb_build_object('q', pg_temp.tok('last') || '-n')) -> 'items' -> 0,
  jsonb_build_object(
    'id', pg_temp.cid('nell'),
    'username', (select e.username from public.employees e where e.id = pg_temp.cid('nell')),
    'firstName', 'Nell',
    'lastName', pg_temp.tok('last'),
    'phone', pg_temp.tok('last') || '-n',
    'hireDate', '2030-01-10',
    'active', true,
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('rider'), 'name', 'Rider'),
    'createdAt', '2030-01-02T03:04:05.678Z',
    'updatedAt', '2030-02-03T04:05:06.789Z'
  ),
  'list_employees wire row: camelCase keys, hireDate plain date, ms-precision Z timestamps, role {id, name} = the primary role (rider before washer in enum order)'
);

select is(
  pg_temp.list('owner', 'owner', jsonb_build_object('q', 'quinn ' || pg_temp.tok('last'))) -> 'items' -> 0 -> 'phone',
  'null'::jsonb,
  'list_employees wire row: a null phone stays JSON null'
);

select is(pg_temp.list_q('owner', 'owner', '{"page": 0}'), pg_temp.invalid('page'), 'list_employees page=0 -> 400 field page');
select is(pg_temp.list_q('owner', 'owner', '{"pageSize": 101}'), pg_temp.invalid('pageSize'), 'list_employees pageSize=101 -> 400 field pageSize');
select is(pg_temp.list_q('owner', 'owner', '{"roleId": "boss"}'), pg_temp.invalid('roleId'), 'list_employees roleId=boss -> 400 field roleId');
select is(pg_temp.list_q('owner', 'owner', '{"active": "maybe"}'), pg_temp.invalid('active'), 'list_employees active=maybe -> 400 field active');
select is(pg_temp.list('owner', 'owner', jsonb_build_object('q', repeat('x', 101))), pg_temp.invalid('q'), 'list_employees q of 101 chars -> 400 field q');

select is(
  pg_temp.mine_ids(pg_temp.options('cashier', 'cashier', '{}')),
  array[pg_temp.cid('nell'), pg_temp.cid('nora'), pg_temp.cid('pat'), pg_temp.cid('quinn'), pg_temp.cid('rae'), pg_temp.twin_lo(), pg_temp.twin_hi()],
  'list_employee_options as cashier (allowed): active subjects only (Sam, Uma inactive out), ordered like the list'
);

select is(
  pg_temp.mine_ids(pg_temp.options('owner', 'owner', '{"permission": "inventory.logs"}')),
  array[pg_temp.cid('nell'), pg_temp.cid('quinn'), pg_temp.cid('rae')],
  'list_employee_options permission=inventory.logs: Nell (washer grant), Quinn (washer), Rae (helper); Sam cashier inactive out'
);

select is(
  pg_temp.mine_ids(pg_temp.options('owner', 'owner', '{"permission": "trips.drive"}')),
  array[pg_temp.cid('nell'), pg_temp.cid('nora'), pg_temp.cid('pat'), pg_temp.twin_lo(), pg_temp.twin_hi()],
  'list_employee_options permission=trips.drive: active riders only (Uma inactive out)'
);

select is(
  pg_temp.mine_ids(pg_temp.options('owner', 'owner', '{"scope": "available_for_trip"}')),
  array[pg_temp.cid('pat'), pg_temp.twin_lo(), pg_temp.twin_hi()],
  'list_employee_options scope=available_for_trip: riders without an open or returning trip: Nell (open) and Ñora (returning) out, Pat (returned) in, Twin x2 in'
);

select is(
  pg_temp.mine_ids(pg_temp.options('owner', 'owner', '{"scope": "available_for_trip", "permission": "inventory.logs"}')),
  array[pg_temp.cid('pat'), pg_temp.twin_lo(), pg_temp.twin_hi()],
  'list_employee_options scope=available_for_trip forces permission trips.drive and ignores permission=inventory.logs'
);

select is(
  (
    select item
    from jsonb_array_elements(pg_temp.options('owner', 'owner', '{}')) as e (item)
    where item ->> 'id' = pg_temp.cid('pat')::text
  ),
  jsonb_build_object('id', pg_temp.cid('pat'), 'name', 'Pat ' || pg_temp.tok('last')),
  'list_employee_options item shape: {id, name = "first last"}'
);

select is(pg_temp.options('owner', 'owner', '{"permission": "boss"}'), pg_temp.invalid('permission'), 'list_employee_options permission=boss -> 400 field permission');
select is(pg_temp.options('owner', 'owner', '{"scope": "everyone"}'), pg_temp.invalid('scope'), 'list_employee_options scope=everyone -> 400 field scope');

select is(
  pg_temp.get('owner', 'owner', pg_temp.cid('pat')) - 'currentPlan' - 'planHistory' - 'pto' - 'absences',
  jsonb_build_object(
    'id', pg_temp.cid('pat'),
    'username', (select e.username from public.employees e where e.id = pg_temp.cid('pat')),
    'firstName', 'Pat',
    'lastName', pg_temp.tok('last'),
    'phone', null,
    'hireDate', '2030-03-15',
    'active', true,
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('rider'), 'name', 'Rider'),
    'createdAt', '2030-01-02T03:04:05.678Z',
    'updatedAt', '2030-02-03T04:05:06.789Z'
  ),
  'get_employee Pat: employee fields at the top level of the detail'
);

select is(
  pg_temp.get('owner', 'owner', pg_temp.cid('pat')) -> 'currentPlan',
  jsonb_build_object(
    'id', pg_temp.cid('plan_b'),
    'employeeId', pg_temp.cid('pat'),
    'employeeName', 'Pat ' || pg_temp.tok('last'),
    'frequency', 'weekly',
    'rateBasis', 'per_period',
    'baseRate', 55000,
    'quota', 100,
    'incentivePerContainer', 500,
    'deductionCapPct', 12.5,
    'restWeekday', 6,
    'ptoDaysOverride', 6,
    'maxLoanAmountOverride', 30000,
    'effectiveFrom', '2030-06-10',
    'effectiveTo', null,
    'createdAt', '2030-06-10T01:02:03.004Z',
    'updatedAt', '2030-06-11T02:03:04.005Z'
  ),
  'get_employee Pat currentPlan: today 2030-06-15 (Manila) is in plan B (from 2030-06-10, open ended); full pay plan wire shape'
);

select is(
  pg_temp.ids_of(pg_temp.get('owner', 'owner', pg_temp.cid('pat')) -> 'planHistory'),
  array[pg_temp.cid('plan_b'), pg_temp.cid('plan_a')],
  'get_employee Pat planHistory: effectiveFrom desc -> plan B (06-10) before plan A (01-01)'
);

select is(
  (pg_temp.get('owner', 'owner', pg_temp.cid('pat')) -> 'planHistory') -> 1,
  jsonb_build_object(
    'id', pg_temp.cid('plan_a'),
    'employeeId', pg_temp.cid('pat'),
    'employeeName', 'Pat ' || pg_temp.tok('last'),
    'frequency', 'daily',
    'rateBasis', 'per_day',
    'baseRate', 55000,
    'quota', null,
    'incentivePerContainer', null,
    'deductionCapPct', null,
    'restWeekday', 0,
    'ptoDaysOverride', null,
    'maxLoanAmountOverride', null,
    'effectiveFrom', '2030-01-01',
    'effectiveTo', '2030-06-09',
    'createdAt', '2030-01-01T00:00:00.000Z',
    'updatedAt', '2030-01-01T00:00:00.000Z'
  ),
  'get_employee Pat planHistory plan A: nullable columns are JSON null, effectiveTo a plain date'
);

select is(
  pg_temp.get('owner', 'owner', pg_temp.cid('pat')) -> 'pto',
  jsonb_build_object('year', 2030, 'allowance', 5, 'used', 9, 'remaining', 0),
  'get_employee Pat pto 2030: override 6 (plan B at 06-15), hired 03-15 -> 13-3 = 10 months -> floor(6*10/12) = 5; used abs1 4 + abs2 3 + abs3 clipped 2 = 9; remaining max(0, 5-9) = 0'
);

select is(
  pg_temp.ids_of(pg_temp.get('owner', 'owner', pg_temp.cid('pat')) -> 'absences'),
  array[pg_temp.cid('abs4'), pg_temp.cid('abs2'), pg_temp.cid('abs1'), pg_temp.cid('abs3')],
  'get_employee Pat absences: from desc (2031-01-02, 06-13, 06-07, 2029-12-30); the 2031 absence is listed though outside the 2030 pto year'
);

select is(
  (select jsonb_agg(a -> 'days' order by n) from jsonb_array_elements(pg_temp.get('owner', 'owner', pg_temp.cid('pat')) -> 'absences') with ordinality as e (a, n)),
  jsonb_build_array(2, 3, 4, 4),
  'get_employee Pat absences days: abs4 2031-01-02..03 no plan -> 2; abs2 06-13..16 plan B rest Sat (06-15) -> 3; abs1 06-07..11 plan A rest Sun (06-09) -> 4; abs3 2029-12-30..2030-01-02 no plan before 2030 -> 4'
);

select is(
  (select a from jsonb_array_elements(pg_temp.get('owner', 'owner', pg_temp.cid('pat')) -> 'absences') as e (a) where a ->> 'id' = pg_temp.cid('abs1')::text),
  jsonb_build_object(
    'id', pg_temp.cid('abs1'),
    'employeeId', pg_temp.cid('pat'),
    'employeeName', 'Pat ' || pg_temp.tok('last'),
    'from', '2030-06-07',
    'to', '2030-06-11',
    'days', 4,
    'createdByName', 'Olive Tester',
    'createdAt', '2030-06-12T00:00:00.000Z'
  ),
  'get_employee absence wire shape: employeeName and createdByName are "first last" of the employee and the creator'
);

select is(
  (select jsonb_build_object('currentPlan', d -> 'currentPlan', 'planHistory', d -> 'planHistory', 'absences', d -> 'absences', 'pto', d -> 'pto') from (select pg_temp.get('owner', 'owner', pg_temp.cid('quinn')) as d) x),
  jsonb_build_object('currentPlan', null, 'planHistory', '[]'::jsonb, 'absences', '[]'::jsonb, 'pto', jsonb_build_object('year', 2030, 'allowance', 12, 'used', 0, 'remaining', 12)),
  'get_employee Quinn (no plan, no absence): currentPlan null, empty arrays, pto from the setting in force now (12; the 2030-09-01 value 99 is not yet effective), hired 2028 -> 12 months'
);

select is(pg_temp.get('owner', 'owner', gen_random_uuid()), pg_temp.not_found(), 'get_employee unknown id -> 404 not_found "Not found."');

select is(pg_temp.sql(format('select to_jsonb((app.plan_in_effect(%L::uuid, %L::date)).id)', pg_temp.cid('pat'), '2029-12-31')), null::jsonb, 'plan_in_effect Pat 2029-12-31: before every plan -> none');
select is(pg_temp.sql(format('select to_jsonb((app.plan_in_effect(%L::uuid, %L::date)).id)', pg_temp.cid('pat'), '2030-01-01')), to_jsonb(pg_temp.cid('plan_a')), 'plan_in_effect Pat 2030-01-01: effective_from is inclusive -> plan A');
select is(pg_temp.sql(format('select to_jsonb((app.plan_in_effect(%L::uuid, %L::date)).id)', pg_temp.cid('pat'), '2030-06-09')), to_jsonb(pg_temp.cid('plan_a')), 'plan_in_effect Pat 2030-06-09: effective_to is inclusive -> plan A');
select is(pg_temp.sql(format('select to_jsonb((app.plan_in_effect(%L::uuid, %L::date)).id)', pg_temp.cid('pat'), '2030-06-10')), to_jsonb(pg_temp.cid('plan_b')), 'plan_in_effect Pat 2030-06-10: the day after plan A ends -> plan B');
select is(pg_temp.sql(format('select to_jsonb((app.plan_in_effect(%L::uuid, %L::date)).id)', gen_random_uuid(), '2030-06-10')), null::jsonb, 'plan_in_effect unknown employee -> none');

select is(
  pg_temp.sql(format('select to_jsonb(array(select p.id from app.list_pay_plans(%L::uuid) p))', pg_temp.cid('pat'))),
  jsonb_build_array(pg_temp.cid('plan_b'), pg_temp.cid('plan_a')),
  'list_pay_plans Pat: effective_from desc -> plan B, plan A'
);

select is(
  pg_temp.sql(format('select to_jsonb(app.working_days(%L::date, %L::date, array(select p from app.list_pay_plans(%L::uuid) p)))', '2030-06-07', '2030-06-11', pg_temp.cid('pat'))),
  to_jsonb(4),
  'working_days Pat 06-07..06-11: 5 days; 06-09 is Sunday under plan A (rest 0, effective_to 06-09 inclusive) -> 4'
);

select is(
  pg_temp.sql(format('select to_jsonb(app.working_days(%L::date, %L::date, array(select p from app.list_pay_plans(%L::uuid) p)))', '2030-06-13', '2030-06-16', pg_temp.cid('pat'))),
  to_jsonb(3),
  'working_days Pat 06-13..06-16: plan B rest Saturday; 06-15 is Saturday -> 3 (Thu, Fri, Sun)'
);

select is(
  pg_temp.sql(format('select to_jsonb(app.working_days(%L::date, %L::date, array(select p from app.list_pay_plans(%L::uuid) p)))', '2030-06-15', '2030-06-15', pg_temp.cid('pat'))),
  to_jsonb(0),
  'working_days Pat single rest day 06-15 (Saturday, plan B) -> 0'
);

select is(
  pg_temp.sql(format('select to_jsonb(app.working_days(%L::date, %L::date, array(select p from app.list_pay_plans(%L::uuid) p)))', '2030-06-11', '2030-06-10', pg_temp.cid('pat'))),
  to_jsonb(0),
  'working_days from after to -> 0 (the TS loop never runs)'
);

select is(
  pg_temp.sql(format('select to_jsonb(app.working_days(%L::date, %L::date, array(select p from app.list_pay_plans(%L::uuid) p)))', '2029-12-30', '2030-01-02', pg_temp.cid('pat'))),
  to_jsonb(4),
  'working_days Pat 2029-12-30..2030-01-02: 2029 days have no plan (counted), 01-01 and 01-02 are Tue/Wed under plan A rest Sunday -> 4'
);

select is(
  pg_temp.sql(format('select to_jsonb(app.working_days(%L::date, %L::date, %L::app.pay_plan_v[]))', '2030-06-07', '2030-06-11', '{}')),
  to_jsonb(5),
  'working_days with no plans: every calendar day counts -> 5'
);

select is(
  pg_temp.sql(format('select to_jsonb(app.working_days(%L::date, %L::date, array(select p from app.list_pay_plans(%L::uuid) p)))', '2030-07-08', '2030-07-14', pg_temp.cid('rae'))),
  to_jsonb(7),
  'working_days Rae (plan C, rest_weekday null) 07-08..07-14: no rest day -> 7'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2030)', pg_temp.cid('pat'))),
  jsonb_build_object('year', 2030, 'allowance', 5, 'used', 9, 'remaining', 0),
  'pto_balance Pat 2030: floor(6*10/12) = 5, used 4 + 3 + 2 = 9, remaining max(0, -4) = 0'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2029)', pg_temp.cid('pat'))),
  jsonb_build_object('year', 2029, 'allowance', 0, 'used', 2, 'remaining', 0),
  'pto_balance Pat 2029: hired 2030 > 2029 -> 0 months -> allowance 0 (today is past 2029-12-31, setting read at the year end); used abs3 clipped 2029-12-30..31 = 2 days (no plan)'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2030)', pg_temp.cid('quinn'))),
  jsonb_build_object('year', 2030, 'allowance', 12, 'used', 0, 'remaining', 12),
  'pto_balance Quinn 2030: no plan override -> setting at now (12, not the later 99); hired 2028 -> 12 months -> 12'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2029)', pg_temp.cid('quinn'))),
  jsonb_build_object('year', 2029, 'allowance', 10, 'used', 0, 'remaining', 10),
  'pto_balance Quinn 2029: year already over -> setting read at Manila 2029-12-31 00:00 (= 2029-12-30T16:00Z): the 10 row, not the 2030 row 12'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2031)', pg_temp.cid('quinn'))),
  jsonb_build_object('year', 2031, 'allowance', 12, 'used', 0, 'remaining', 12),
  'pto_balance Quinn 2031: future year -> at = today and setting read at now (12)'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2030)', pg_temp.cid('rae'))),
  jsonb_build_object('year', 2030, 'allowance', 3, 'used', 2, 'remaining', 1),
  'pto_balance Rae 2030: override 7, hired 07-10 -> 13-7 = 6 months -> floor(7*6/12) = floor(3.5) = 3; used 07-15..16 = 2 (no rest day); remaining 1'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2030)', pg_temp.cid('sam'))),
  jsonb_build_object('year', 2030, 'allowance', 0, 'used', 0, 'remaining', 0),
  'pto_balance Sam 2030: an override of 0 is kept (not replaced by the setting 12) -> allowance 0'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 1990)', pg_temp.cid('quinn'))),
  jsonb_build_object('error', 'setting.not_set', 'status', 422, 'message', 'Setting pto.daysPerYear is not set.', 'details', jsonb_build_object('key', 'pto.daysPerYear')),
  'pto_balance with no setting in force at the year end (1990) -> 422 setting.not_set with the key'
);

select is(
  pg_temp.sql(format('select app.pto_balance(%L::uuid, 2030)', gen_random_uuid())),
  pg_temp.not_found(),
  'pto_balance unknown employee -> 404 not_found "Not found."'
);

select * from finish();
rollback;
