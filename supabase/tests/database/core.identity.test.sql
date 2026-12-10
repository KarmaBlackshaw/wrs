begin;
create extension if not exists pgtap with schema extensions;

select plan(66);

create function pg_temp.identity_error(statement text)
returns jsonb
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  execute statement;

  return null;
exception when others then
  get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;

  if error_state <> 'PGRST' then
    return jsonb_build_object('sqlstate', error_state);
  end if;

  return jsonb_build_object('sqlstate', error_state, 'body', error_message::jsonb, 'detail', error_detail::jsonb);
end;
$$;

create function pg_temp.api_error(status integer, code text, message text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'sqlstate', 'PGRST',
    'body', jsonb_build_object('code', code, 'message', message, 'details', null, 'hint', null),
    'detail', jsonb_build_object('status', status, 'headers', jsonb_build_object())
  )
$$;

create temp table identity_fixtures (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null
);

insert into identity_fixtures (label, username)
select fixture.label, 'Identity_' || fixture.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('owner'), ('cashier'), ('multi'), ('inactive'), ('no_roles'), ('ghost'), ('created')) as fixture (label);

create function pg_temp.fixture_id(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from identity_fixtures f where f.label = fixture_label
$$;

grant select on identity_fixtures to authenticated;
grant execute on function pg_temp.identity_error(text) to authenticated, anon;
grant execute on function pg_temp.api_error(integer, text, text) to authenticated;
grant execute on function pg_temp.fixture_id(text) to authenticated;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.username, f.label from identity_fixtures f where f.label in ('owner', 'cashier', 'multi', 'inactive', 'no_roles') loop
    perform app.auth_user_create(fixture.id, fixture.username, 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select f.id, f.username, date '2026-01-05', initcap(replace(f.label, '_', ' ')), 'Tester', f.label <> 'inactive'
from identity_fixtures f
where f.label in ('owner', 'cashier', 'multi', 'inactive', 'no_roles');

insert into public.employee_roles (employee_id, role)
select pg_temp.fixture_id(held.label), held.role::public.role
from (values ('owner', 'owner'), ('cashier', 'cashier'), ('multi', 'rider'), ('multi', 'cashier'), ('inactive', 'owner')) as held (label, role);

select is(
  (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum) from pg_attribute a where a.attrelid = 'app.actor'::regclass and a.attnum > 0),
  'id uuid, name text, roles role[], active_role role',
  'app.actor = (id uuid, name text, roles role[], active_role role), the TActor shape'
);

select is(pg_get_function_arguments('app.employee_id()'::regprocedure) || ' -> ' || pg_get_function_result('app.employee_id()'::regprocedure), ' -> uuid', 'app.employee_id() returns uuid');
select is(pg_get_function_arguments('app.actor()'::regprocedure) || ' -> ' || pg_get_function_result('app.actor()'::regprocedure), ' -> app.actor', 'app.actor() returns app.actor');
select is(pg_get_function_arguments('app.require_role(public.role[])'::regprocedure) || ' -> ' || pg_get_function_result('app.require_role(public.role[])'::regprocedure), 'VARIADIC allowed role[] -> app.actor', 'app.require_role(variadic allowed role[]) returns app.actor');
select is(pg_get_function_arguments('app.has_role(public.role)'::regprocedure) || ' -> ' || pg_get_function_result('app.has_role(public.role)'::regprocedure), 'r role -> boolean', 'app.has_role(r role) returns boolean');
select is(pg_get_function_arguments('app.is_active_employee()'::regprocedure) || ' -> ' || pg_get_function_result('app.is_active_employee()'::regprocedure), ' -> boolean', 'app.is_active_employee() returns boolean');
select is(pg_get_function_arguments('app.manila_date(timestamptz)'::regprocedure) || ' -> ' || pg_get_function_result('app.manila_date(timestamptz)'::regprocedure), 'ts timestamp with time zone -> date', 'app.manila_date(ts timestamptz) returns date');
select is(pg_get_function_arguments('app.manila_today()'::regprocedure) || ' -> ' || pg_get_function_result('app.manila_today()'::regprocedure), ' -> date', 'app.manila_today() returns date');
select is(pg_get_function_arguments('app.manila_day_start(date)'::regprocedure) || ' -> ' || pg_get_function_result('app.manila_day_start(date)'::regprocedure), 'd date -> timestamp with time zone', 'app.manila_day_start(d date) returns timestamptz');
select is(pg_get_function_arguments('app.username_email(text)'::regprocedure) || ' -> ' || pg_get_function_result('app.username_email(text)'::regprocedure), 'username text -> text', 'app.username_email(username text) returns text');
select is(pg_get_function_arguments('app.auth_user_create(uuid, text, text)'::regprocedure) || ' -> ' || pg_get_function_result('app.auth_user_create(uuid, text, text)'::regprocedure), 'id uuid, username text, password text -> void', 'app.auth_user_create(id uuid, username text, password text) returns void');
select is(pg_get_function_arguments('app.auth_user_set_password(uuid, text)'::regprocedure) || ' -> ' || pg_get_function_result('app.auth_user_set_password(uuid, text)'::regprocedure), 'id uuid, password text -> void', 'app.auth_user_set_password(id uuid, password text) returns void');

create temp table identity_functions (fn regprocedure primary key);

insert into identity_functions (fn) values
  ('app.employee_id()'),
  ('app.actor()'),
  ('app.require_role(public.role[])'),
  ('app.has_role(public.role)'),
  ('app.is_active_employee()'),
  ('app.manila_date(timestamptz)'),
  ('app.manila_today()'),
  ('app.manila_day_start(date)'),
  ('app.username_email(text)'),
  ('app.auth_user_create(uuid, text, text)'),
  ('app.auth_user_set_password(uuid, text)');

select is(
  (select count(*) from identity_functions f join pg_proc p on p.oid = f.fn where p.proconfig = array['search_path=""']),
  11::bigint,
  'all 11 identity functions pin search_path to empty'
);

select is(
  array(select p.proname::text from identity_functions f join pg_proc p on p.oid = f.fn where p.prosecdef order by 1),
  array['actor', 'auth_user_create', 'auth_user_set_password', 'employee_id', 'has_role', 'is_active_employee', 'require_role'],
  'security definer: the 5 identity readers (RLS-safe) and the 2 auth writers; time and email helpers stay invoker'
);

select is(
  array(select p.proname::text from identity_functions f join pg_proc p on p.oid = f.fn where p.provolatile = 's' order by 1),
  array['actor', 'employee_id', 'has_role', 'is_active_employee', 'manila_date', 'manila_day_start', 'manila_today', 'require_role'],
  'identity readers and the 3 Manila helpers are stable'
);

select is(
  (select count(*) from identity_functions f where has_function_privilege('anon', f.fn, 'execute')),
  0::bigint,
  'anon executes none of the 11 identity functions'
);

select is(
  array(select p.proname::text from identity_functions f join pg_proc p on p.oid = f.fn where has_function_privilege('authenticated', f.fn, 'execute') order by 1),
  array['actor', 'employee_id', 'has_role', 'is_active_employee'],
  'authenticated executes exactly employee_id, actor, has_role, is_active_employee'
);

select is(
  array[
    has_function_privilege('authenticated', 'app.auth_user_create(uuid, text, text)', 'execute'),
    has_function_privilege('anon', 'app.auth_user_create(uuid, text, text)', 'execute'),
    has_function_privilege('authenticated', 'app.auth_user_set_password(uuid, text)', 'execute'),
    has_function_privilege('anon', 'app.auth_user_set_password(uuid, text)', 'execute')
  ],
  array[false, false, false, false],
  'auth_user_create and auth_user_set_password: not executable by authenticated or anon'
);

select is(
  array[has_schema_privilege('authenticated', 'app', 'usage'), has_schema_privilege('authenticated', 'api', 'usage')],
  array[true, true],
  'authenticated has usage on schemas app and api'
);

select is(app.manila_date('2026-12-09T15:59:59.999Z'), date '2026-12-09', 'manila_date: 2026-12-09T15:59:59.999Z + 8h = 2026-12-09 23:59:59.999 Manila -> 2026-12-09');
select is(app.manila_date('2026-12-09T16:00:00Z'), date '2026-12-10', 'manila_date: 2026-12-09T16:00:00Z + 8h = 2026-12-10 00:00 Manila -> 2026-12-10');
select is(app.manila_day_start('2026-12-10'), '2026-12-09T16:00:00Z'::timestamptz, 'manila_day_start: new Date("2026-12-10T00:00:00+08:00") = 2026-12-09T16:00:00Z');
select is(app.manila_day_start('2026-12-10') + interval '1 day', '2026-12-10T16:00:00Z'::timestamptz, 'manilaDayBounds end: start + 24h = 2026-12-10T16:00:00Z');

select set_config('wrs.now', '2026-12-09T15:59:59.999Z', true);
select is(app.manila_today(), date '2026-12-09', 'manila_today: wrs.now 2026-12-09T15:59:59.999Z -> Manila 2026-12-09');
select set_config('wrs.now', '2026-12-09T16:00:00Z', true);
select is(app.manila_today(), date '2026-12-10', 'manila_today: wrs.now 2026-12-09T16:00:00Z -> Manila 2026-12-10');
select set_config('wrs.now', '', true);

select is(app.username_email('  Owner '), 'owner@wrs.invalid', 'username_email: lower(btrim("  Owner ")) || "@wrs.invalid" = owner@wrs.invalid');
select is(app.username_email('CASHIER'), 'cashier@wrs.invalid', 'username_email: CASHIER -> cashier@wrs.invalid (case-insensitive login, D1)');

select app.auth_user_create(pg_temp.fixture_id('created'), '  ' || (select username from identity_fixtures where label = 'created') || ' ', 'first-pass');

select is(
  (select count(*) from auth.users u where u.id = pg_temp.fixture_id('created')),
  1::bigint,
  'auth_user_create: exactly one auth.users row for the id'
);

select is(
  (
    select jsonb_build_object(
      'email', u.email, 'aud', u.aud, 'role', u.role, 'instance_id', u.instance_id,
      'raw_app_meta_data', u.raw_app_meta_data, 'is_confirmed', u.email_confirmed_at is not null,
      'confirmation_token', u.confirmation_token, 'recovery_token', u.recovery_token,
      'email_change_token_new', u.email_change_token_new, 'email_change', u.email_change
    )
    from auth.users u
    where u.id = pg_temp.fixture_id('created')
  ),
  jsonb_build_object(
    'email', app.username_email((select username from identity_fixtures where label = 'created')),
    'aud', 'authenticated', 'role', 'authenticated', 'instance_id', '00000000-0000-0000-0000-000000000000',
    'raw_app_meta_data', '{"provider":"email","providers":["email"]}'::jsonb, 'is_confirmed', true,
    'confirmation_token', '', 'recovery_token', '', 'email_change_token_new', '', 'email_change', ''
  ),
  'auth_user_create: email = username_email of the padded mixed-case username, confirmed, aud/role authenticated, zero instance, email provider, P8 token columns are empty strings'
);

select is(
  (select u.encrypted_password like '$2%' and u.encrypted_password = extensions.crypt('first-pass', u.encrypted_password) from auth.users u where u.id = pg_temp.fixture_id('created')),
  true,
  'auth_user_create: encrypted_password is a bcrypt hash of first-pass'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('provider', i.provider, 'provider_id', i.provider_id, 'sub', i.identity_data ->> 'sub', 'email', i.identity_data ->> 'email', 'identity_email', i.email))
    from auth.identities i
    where i.user_id = pg_temp.fixture_id('created')
  ),
  jsonb_build_array(jsonb_build_object(
    'provider', 'email',
    'provider_id', pg_temp.fixture_id('created')::text,
    'sub', pg_temp.fixture_id('created')::text,
    'email', app.username_email((select username from identity_fixtures where label = 'created')),
    'identity_email', app.username_email((select username from identity_fixtures where label = 'created'))
  )),
  'auth_user_create: exactly one email identity, provider_id = sub = id, email = username_email'
);

select app.auth_user_set_password(pg_temp.fixture_id('created'), 'second-pass');

select is(
  (
    select array[
      u.encrypted_password = extensions.crypt('second-pass', u.encrypted_password),
      u.encrypted_password = extensions.crypt('first-pass', u.encrypted_password)
    ]
    from auth.users u
    where u.id = pg_temp.fixture_id('created')
  ),
  array[true, false],
  'auth_user_set_password: second-pass now verifies and first-pass no longer does'
);

select is(
  (select u.encrypted_password = extensions.crypt('pass-owner', u.encrypted_password) from auth.users u where u.id = pg_temp.fixture_id('owner')),
  true,
  'auth_user_set_password: another user keeps its own password'
);

select pg_temp.as_employee(pg_temp.fixture_id('ghost'));

select is(pg_temp.identity_error('select app.employee_id()'), pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'), 'auth.ts:40-42 no employee row -> employee_id 401 unauthorized');
select is(pg_temp.identity_error('select app.actor()'), pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'), 'auth.ts:40-42 no employee row -> actor 401 unauthorized');
select is(app.is_active_employee(), false, 'is_active_employee: no employee row -> false');
select is(app.has_role('owner'), false, 'has_role: no employee row -> false');

select pg_temp.as_employee(pg_temp.fixture_id('inactive'), 'owner');

select is(pg_temp.identity_error('select app.employee_id()'), pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'), 'auth.ts:38-42 inactive employee -> employee_id 401 unauthorized');
select is(pg_temp.identity_error('select app.actor()'), pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'), 'auth.ts:38-42 inactive employee holding owner with header owner -> actor 401');
select is(app.is_active_employee(), false, 'is_active_employee: inactive -> false');
select is(app.has_role('owner'), false, 'has_role: inactive employee holding owner -> false');

set local role postgres;
select is(pg_temp.identity_error($$select app.require_role('owner')$$), pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'), 'auth.ts:40-42 runs before the gate: inactive owner, header owner, gate owner -> 401, not a pass');

select pg_temp.as_employee(pg_temp.fixture_id('owner'));

select is(app.employee_id(), pg_temp.fixture_id('owner'), 'employee_id: active owner -> own id');
select is(app.actor(), row(pg_temp.fixture_id('owner'), 'Owner Tester', '{owner}'::public.role[], 'owner'::public.role)::app.actor, 'auth.ts:55,61 ungated, header absent, roles [owner] -> activeRole roles[0] = owner, name "Owner Tester"');
select is(app.is_active_employee(), true, 'is_active_employee: active owner -> true');
select is(app.has_role('owner'), true, 'has_role: owner holds owner');
select is(app.has_role('cashier'), false, 'has_role: owner does not hold cashier');

set local role postgres;
select is(pg_temp.identity_error($$select app.require_role('owner')$$), pg_temp.api_error(403, 'auth.role_not_held', 'You don''t hold that role.'), 'auth.ts:45-49 gated, header absent -> heldRole undefined -> 403 auth.role_not_held (no roles[0] fallback on gated routes)');

select pg_temp.as_employee(pg_temp.fixture_id('owner'), 'owner');
set local role postgres;

select is(app.require_role('owner'), row(pg_temp.fixture_id('owner'), 'Owner Tester', '{owner}'::public.role[], 'owner'::public.role)::app.actor, 'auth.ts:45,55,61 gate owner, header owner held -> actor with activeRole owner');
select is(app.require_role('cashier', 'owner'), row(pg_temp.fixture_id('owner'), 'Owner Tester', '{owner}'::public.role[], 'owner'::public.role)::app.actor, 'auth.ts:51 gate [cashier, owner] includes held owner -> pass');
select is(pg_temp.identity_error($$select app.require_role('cashier', 'rider')$$), pg_temp.api_error(403, 'auth.role_forbidden', 'Your role can''t do this.'), 'auth.ts:51-53 header owner held, gate [cashier, rider] -> 403 auth.role_forbidden');

select pg_temp.as_employee(pg_temp.fixture_id('cashier'), 'owner');

select is(app.actor(), row(pg_temp.fixture_id('cashier'), 'Cashier Tester', '{cashier}'::public.role[], 'cashier'::public.role)::app.actor, 'auth.ts:45,55 ungated, header owner not held -> heldRole undefined -> roles[0] = cashier, no error');

set local role postgres;
select is(pg_temp.identity_error($$select app.require_role('owner')$$), pg_temp.api_error(403, 'auth.role_not_held', 'You don''t hold that role.'), 'auth.ts:47-49 header owner not held by cashier -> 403 auth.role_not_held (before the allowed check)');

select pg_temp.as_employee(pg_temp.fixture_id('cashier'), 'Cashier');
set local role postgres;

select is(pg_temp.identity_error($$select app.require_role('cashier')$$), pg_temp.api_error(403, 'auth.role_not_held', 'You don''t hold that role.'), 'auth.ts:45 role === header is case-sensitive: header Cashier is not held -> 403 auth.role_not_held');

select pg_temp.as_employee(pg_temp.fixture_id('multi'));

select is(app.actor(), row(pg_temp.fixture_id('multi'), 'Multi Tester', '{cashier,rider}'::public.role[], 'cashier'::public.role)::app.actor, 'auth.ts:44,55 roles in enum order (rider inserted first): [cashier, rider], header absent -> roles[0] = cashier');
select is(app.has_role('rider'), true, 'has_role: held roles, not the active one: multi holds rider while active is cashier');

select pg_temp.as_employee(pg_temp.fixture_id('multi'), 'rider');

select is(app.actor(), row(pg_temp.fixture_id('multi'), 'Multi Tester', '{cashier,rider}'::public.role[], 'rider'::public.role)::app.actor, 'auth.ts:45,55 ungated, header rider held -> activeRole rider');

set local role postgres;
select is(app.require_role('rider'), row(pg_temp.fixture_id('multi'), 'Multi Tester', '{cashier,rider}'::public.role[], 'rider'::public.role)::app.actor, 'auth.ts:45,55 gate rider, header rider held -> actor with activeRole rider');
select is(pg_temp.identity_error($$select app.require_role('owner')$$), pg_temp.api_error(403, 'auth.role_forbidden', 'Your role can''t do this.'), 'auth.ts:51-53 header rider held, gate owner -> 403 auth.role_forbidden');
select is(pg_temp.identity_error($$select app.require_role('cashier')$$), pg_temp.api_error(403, 'auth.role_forbidden', 'Your role can''t do this.'), 'auth.ts:51-53 gate checks the header role only: multi holds cashier but header rider, gate cashier -> 403 auth.role_forbidden');

select pg_temp.as_employee(pg_temp.fixture_id('no_roles'));

select is(app.employee_id(), pg_temp.fixture_id('no_roles'), 'employee_id: active employee with no roles -> own id');
select is(pg_temp.identity_error('select app.actor()'), pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'), 'auth.ts:55-59 ungated, no roles -> activeRole undefined -> 401 unauthorized');
select is(app.is_active_employee(), true, 'is_active_employee: active employee with no roles -> true');
select is(app.has_role('owner'), false, 'has_role: no roles -> false');

select pg_temp.as_employee(pg_temp.fixture_id('no_roles'), 'owner');
set local role postgres;

select is(pg_temp.identity_error($$select app.require_role('owner')$$), pg_temp.api_error(403, 'auth.role_not_held', 'You don''t hold that role.'), 'auth.ts:47-49 gated, no roles, header owner -> 403 auth.role_not_held (the gate fires before the 401 at :57)');

select pg_temp.as_anon();

select is(pg_temp.identity_error('select app.actor()'), jsonb_build_object('sqlstate', '42501'), 'anon: no usage on schema app -> 42501 permission denied');

select pg_temp.as_postgres();

select * from finish();
rollback;
