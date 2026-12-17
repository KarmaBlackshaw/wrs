begin;
create extension if not exists pgtap with schema extensions;

select plan(57);

create temp table ewt_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into ewt_ids (label) values (cid.label) on conflict do nothing;
  select i.id from ewt_ids i where i.label = cid.label;
$$;

create temp table ewt_tokens (
  label text primary key,
  value text not null
);

insert into ewt_tokens (label, value)
values
  ('user', 'ewt' || substr(md5(random()::text), 1, 10)),
  ('phone', 'ewp' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok(label text)
returns text
language sql
stable
as $$
  select t.value from ewt_tokens t where t.label = tok.label
$$;

create temp table ewt_out (
  label text primary key,
  body jsonb
);

create function pg_temp.out(label text)
returns jsonb
language sql
stable
as $$
  select o.body from ewt_out o where o.label = out.label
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
  error_constraint text;
begin
  if persona = 'anon' then
    perform pg_temp.as_anon();
  else
    perform pg_temp.as_employee(pg_temp.cid(persona), workspace);
  end if;

  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail, error_constraint = constraint_name;
      result := case
        when error_state = 'PGRST' then jsonb_strip_nulls(jsonb_build_object(
          'error', error_message::jsonb ->> 'code',
          'status', (error_detail::jsonb ->> 'status')::int,
          'message', error_message::jsonb ->> 'message',
          'details', (error_message::jsonb ->> 'details')::jsonb
        ))
        else jsonb_strip_nulls(jsonb_build_object('error', error_state, 'constraint', nullif(error_constraint, '')))
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.create_employee(persona text, workspace text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(create_employee.persona, create_employee.workspace, format('select api.create_employee(%L::jsonb)', create_employee.body))
$$;

create function pg_temp.update_employee(persona text, workspace text, employee_id uuid, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    update_employee.persona,
    update_employee.workspace,
    format('select api.update_employee(%L::uuid, %L::jsonb)', update_employee.employee_id, update_employee.body)
  )
$$;

create function pg_temp.set_password(persona text, workspace text, employee_id uuid, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    set_password.persona,
    set_password.workspace,
    format('select ''"void"''::jsonb from (select api.set_employee_password(%L::uuid, %L::jsonb)) as r', set_password.employee_id, set_password.body)
  )
$$;

create function pg_temp.create_plan(persona text, workspace text, employee_id uuid, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    create_plan.persona,
    create_plan.workspace,
    format('select api.create_pay_plan(%L::uuid, %L::jsonb)', create_plan.employee_id, create_plan.body)
  )
$$;

create function pg_temp.set_access(persona text, workspace text, employee_id uuid, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    set_access.persona,
    set_access.workspace,
    format('select api.set_employee_access(%L::uuid, %L::jsonb)', set_access.employee_id, set_access.body)
  )
$$;

create function pg_temp.role_access(variadic p_roles public.role[])
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'roleId', pg_temp.role_id_for(variadic role_access.p_roles),
    'permissions', to_jsonb(array(
      select distinct rp.permission
      from public.roles r
      join public.role_permissions rp on rp.role_id = r.id
      where r.builtin_key = any (role_access.p_roles)
    ))
  )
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

create function pg_temp.last_owner()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'employee.last_owner', 'status', 409, 'message', 'At least one active employee must be able to manage roles.')
$$;

create function pg_temp.new_employee(overrides jsonb)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'firstName', 'Ana',
    'lastName', 'Cruz',
    'username', pg_temp.tok('user') || '_new',
    'password', 'secret123',
    'roleId', pg_temp.builtin_role_id('rider'),
    'hireDate', '2030-02-01'
  ) || new_employee.overrides
$$;

create function pg_temp.new_plan(overrides jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'frequency', 'daily',
    'rateBasis', 'per_day',
    'baseRate', 50000,
    'effectiveFrom', '2030-08-01'
  ) || new_plan.overrides
$$;

create temp table ewt_people (
  label text primary key,
  first_name text not null,
  phone text,
  roles public.role[] not null
);

insert into ewt_people (label, first_name, phone, roles)
values
  ('owner', 'Olive', null, '{owner}'),
  ('owner2', 'Otto', null, '{owner}'),
  ('cashier', 'Cass', null, '{cashier}'),
  ('mgr', 'Mia', null, '{cashier}'),
  ('tgt', 'Tess', pg_temp.tok('phone'), '{rider}'),
  ('pw', 'Paul', null, '{rider}'),
  ('pp', 'Pia', null, '{rider}'),
  ('pp2', 'Pete', null, '{washer}'),
  ('pp3', 'Pam', null, '{helper}');

do $$
declare
  person record;
begin
  for person in select p.label from ewt_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), pg_temp.tok('user') || '_' || person.label, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, phone, active, hire_date, first_name, last_name, role_id, created_at, updated_at)
select pg_temp.cid(p.label), pg_temp.tok('user') || '_' || p.label, p.phone, true, date '2030-01-05', p.first_name, 'Tester', pg_temp.role_id_for(variadic p.roles), '2030-01-02T03:04:05.678Z', '2030-02-03T04:05:06.789Z'
from ewt_people p;

insert into public.employee_permission_overrides (employee_id, permission, effect)
values (pg_temp.cid('mgr'), 'staff.manage', 'grant');

insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, effective_from, effective_to, created_at, updated_at)
values
  (pg_temp.cid('plan_open'), pg_temp.cid('pp'), 'daily', 'per_day', 55000, '2030-01-01', null, '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'),
  (pg_temp.cid('plan_closed'), pg_temp.cid('pp3'), 'monthly', 'per_period', 40000, '2030-01-01', '2030-03-31', '2030-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z');

insert into auth.sessions (id, user_id, created_at, updated_at)
values (pg_temp.cid('pw_session'), pg_temp.cid('pw'), now(), now());

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  (
    select array_agg(format('%s:%s:%s:%s:%s', p.proname, p.provolatile, p.prosecdef::text, pg_get_function_identity_arguments(p.oid), format_type(p.prorettype, null)) order by p.proname)
    from pg_proc p
    where p.pronamespace = 'api'::regnamespace
      and p.proname in ('create_employee', 'update_employee', 'set_employee_password', 'create_pay_plan')
  ),
  array[
    'create_employee:v:false:body jsonb:jsonb',
    'create_pay_plan:v:false:employee_id uuid, body jsonb:jsonb',
    'set_employee_password:v:false:id uuid, body jsonb:void',
    'update_employee:v:false:id uuid, body jsonb:jsonb'
  ],
  'api wrappers: volatile, security invoker, argument names id/employee_id/body, set_employee_password returns void'
);

select is(
  (
    select array_agg(format('%s:%s:%s:%s', p.proname, p.provolatile, p.prosecdef::text, array_to_string(p.proconfig, ',')) order by p.proname)
    from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname in ('create_employee', 'update_employee', 'set_employee_password', 'create_pay_plan')
  ),
  array[
    'create_employee:v:true:search_path=""',
    'create_pay_plan:v:true:search_path=""',
    'set_employee_password:v:true:search_path=""',
    'update_employee:v:true:search_path=""'
  ],
  'app domain functions: volatile, security definer, search_path pinned to empty'
);

select is(
  array[
    has_function_privilege('authenticated', 'api.create_employee(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.update_employee(uuid, jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.set_employee_password(uuid, jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.create_pay_plan(uuid, jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.create_employee(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.update_employee(uuid, jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.set_employee_password(uuid, jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.create_pay_plan(uuid, jsonb)', 'execute')
  ],
  array[true, true, true, true, true, true, true, true],
  'authenticated can execute the four api wrappers and the app functions they call'
);

select is(
  array[
    has_function_privilege('anon', 'api.create_employee(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.update_employee(uuid, jsonb)', 'execute'),
    has_function_privilege('anon', 'api.set_employee_password(uuid, jsonb)', 'execute'),
    has_function_privilege('anon', 'api.create_pay_plan(uuid, jsonb)', 'execute'),
    has_function_privilege('anon', 'app.create_employee(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.password_input(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.employee_input(jsonb, boolean)', 'execute'),
    has_function_privilege('authenticated', 'app.lock_employee(uuid)', 'execute'),
    has_function_privilege('public', 'app.lock_employee(uuid)', 'execute')
  ],
  array[false, false, false, false, false, false, false, false, false],
  'anon cannot execute the wrappers; internal helpers password_input, employee_input, lock_employee have no grant'
);

select is(
  array[
    pg_temp.create_employee('anon', null, pg_temp.new_employee('{}')),
    pg_temp.update_employee('anon', null, pg_temp.cid('tgt'), '{}'),
    pg_temp.set_password('anon', null, pg_temp.cid('pw'), '{"password": "whatever1"}'),
    pg_temp.create_plan('anon', null, pg_temp.cid('pp2'), pg_temp.new_plan('{}'))
  ],
  array[
    '{"error": "42501"}'::jsonb,
    '{"error": "42501"}'::jsonb,
    '{"error": "42501"}'::jsonb,
    '{"error": "42501"}'::jsonb
  ],
  'anon calling any write wrapper is refused with 42501'
);

select is(
  array[
    pg_temp.create_employee('cashier', 'owner', pg_temp.new_employee('{}')),
    pg_temp.update_employee('cashier', 'owner', pg_temp.cid('tgt'), '{}'),
    pg_temp.set_password('cashier', 'owner', pg_temp.cid('pw'), '{"password": "whatever1"}'),
    pg_temp.create_plan('cashier', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{}'))
  ],
  array[pg_temp.not_held(), pg_temp.not_held(), pg_temp.not_held(), pg_temp.not_held()],
  'gate: a cashier sending x-workspace owner gets 403 auth.role_not_held on create, update, password and pay plan'
);

select is(
  array[
    pg_temp.create_employee('cashier', 'cashier', pg_temp.new_employee('{}')),
    pg_temp.update_employee('cashier', 'cashier', pg_temp.cid('tgt'), '{}'),
    pg_temp.set_password('cashier', 'cashier', pg_temp.cid('pw'), '{"password": "whatever1"}'),
    pg_temp.create_plan('cashier', 'cashier', pg_temp.cid('pp2'), pg_temp.new_plan('{}'))
  ],
  array[pg_temp.forbidden(), pg_temp.forbidden(), pg_temp.forbidden(), pg_temp.forbidden()],
  'gate: the write routes need staff.manage or payroll.manage and the cashier role holds neither, so workspace cashier gets 403 auth.role_forbidden'
);

select is(
  array[
    pg_temp.create_employee('owner', null, pg_temp.new_employee('{}')),
    pg_temp.update_employee('owner', null, pg_temp.cid('tgt'), '{}')
  ],
  array[pg_temp.not_held(), pg_temp.not_held()],
  'gate: no x-workspace header on a gated route is 403 auth.role_not_held'
);

select is(
  pg_temp.create_employee('mgr', 'owner', pg_temp.new_employee('{}')),
  pg_temp.forbidden(),
  'create_employee needs staff.manage and staff.roles: an employee holding only staff.manage (cashier role plus grant) gets 403 auth.role_forbidden'
);

select is(
  pg_temp.update_employee('mgr', 'owner', pg_temp.cid('tgt'), '{}') ->> 'id',
  pg_temp.cid('tgt')::text,
  'update_employee needs staff.manage only: the same employee passes the gate'
);

insert into ewt_out (label, body)
values (
  'created',
  pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object(
    'firstName', '  Ana ',
    'lastName', E' Cruz\t',
    'phone', '   ',
    'username', '  ' || upper(pg_temp.tok('user')) || '_New ',
    'roleId', pg_temp.builtin_role_id('cashier'),
    'active', false
  )))
);

select is(
  pg_temp.out('created') - 'id' - 'updatedAt',
  jsonb_build_object(
    'username', upper(pg_temp.tok('user')) || '_New',
    'firstName', 'Ana',
    'lastName', 'Cruz',
    'phone', null,
    'hireDate', '2030-02-01',
    'active', true,
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('cashier'), 'name', 'Cashier'),
    'createdAt', '2030-06-15T04:00:00.000Z'
  ),
  'create: fields trimmed like zod .trim() (NBSP and tab too), phone "   " trims to "" and phone || null stores null, active forced true (body active ignored), role {id, name} of the requested roleId, createdAt = business now 2030-06-15T04:00:00.000Z'
);

select ok(
  app.is_uuid(pg_temp.out('created') ->> 'id'),
  'create: the new employee id is a server-generated uuid'
);

select is(
  (
    select u.email || ':' || (u.encrypted_password = extensions.crypt('secret123', u.encrypted_password))::text || ':' || (u.email_confirmed_at is not null)::text
    from auth.users u
    where u.id = (pg_temp.out('created') ->> 'id')::uuid
  ),
  app.username_email(upper(pg_temp.tok('user')) || '_New') || ':true:true',
  'create: an auth.users row with the same id, email = app.username_email(username) (lower-cased), bcrypt of the given password, email confirmed'
);

select is(
  app.username_email(upper(pg_temp.tok('user')) || '_New'),
  lower(pg_temp.tok('user')) || '_new@wrs.invalid',
  'create: worked example, username "<TOK>_New" maps to email "<tok>_new@wrs.invalid"'
);

select is(
  (select count(*)::integer from auth.identities i where i.user_id = (pg_temp.out('created') ->> 'id')::uuid and i.provider = 'email'),
  1,
  'create: one email identity row for the new auth user'
);

select is(
  (select e.role_id from public.employees e where e.id = (pg_temp.out('created') ->> 'id')::uuid),
  pg_temp.builtin_role_id('cashier'),
  'create: employees.role_id is the requested role'
);

select is(
  pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object('username', pg_temp.tok('user') || '_phone', 'phone', ' 0917-555 '))) ->> 'phone',
  '0917-555',
  'create: phone " 0917-555 " is stored trimmed as "0917-555"'
);

select is(
  pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object('username', '  ' || upper(pg_temp.tok('user')) || '_TGT '))),
  '{"error": "23505", "constraint": "employees_username_unique"}'::jsonb,
  'create: username " <TOK>_TGT " collides case-insensitively with existing "<tok>_tgt" -> 23505 on employees_username_unique (the UI maps it to 409 employee.duplicate_username)'
);

select is(
  (select count(*)::integer from public.employees e where lower(e.username) = lower(pg_temp.tok('user') || '_tgt')),
  1,
  'create: the refused duplicate left no second employee row'
);

select app.auth_user_create(pg_temp.cid('orphan'), pg_temp.tok('user') || '_orphan', 'pass-orphan');

select is(
  pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object('username', pg_temp.tok('user') || '_orphan'))),
  '{"error": "23503", "constraint": "employees_id_fkey"}'::jsonb,
  'create: "<tok>_orphan" has an auth user but no employee -> not reported as a duplicate username; the employee insert fails its auth.users reference (23503)'
);

select is(
  pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object('username', pg_temp.tok('user') || '_dup', 'roleId', gen_random_uuid()))),
  jsonb_build_object('error', 'reference.not_found', 'status', 422, 'message', 'Role not found.', 'details', jsonb_build_object('field', 'roleId')),
  'create: a roleId that is not a role -> 422 reference.not_found on field roleId, before any auth user is created'
);

select is(
  array[
    pg_temp.create_employee('owner', 'owner', '[]'),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{}') - 'firstName'),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"firstName": "   "}')),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"lastName": 5}')),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object('lastName', repeat('x', 256)))),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object('phone', repeat('9', 33)))),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"phone": null}')),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{}') - 'username'),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee(jsonb_build_object('username', repeat('u', 65)))),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{}') - 'password'),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"password": "1234567"}')),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{}') - 'roleId'),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"roleId": "boss"}')),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"roleId": 5}')),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{}') - 'hireDate'),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"hireDate": "2030-02-30"}')),
    pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"hireDate": "2030-2-01"}'))
  ],
  array[
    pg_temp.invalid('body'),
    pg_temp.invalid('firstName'),
    pg_temp.invalid('firstName'),
    pg_temp.invalid('lastName'),
    pg_temp.invalid('lastName'),
    pg_temp.invalid('phone'),
    pg_temp.invalid('phone'),
    pg_temp.invalid('username'),
    pg_temp.invalid('username'),
    pg_temp.invalid('password'),
    pg_temp.invalid('password'),
    pg_temp.invalid('roleId'),
    pg_temp.invalid('roleId'),
    pg_temp.invalid('roleId'),
    pg_temp.invalid('hireDate'),
    pg_temp.invalid('hireDate'),
    pg_temp.invalid('hireDate')
  ],
  'create validation: non-object body, missing/blank/non-string/over-255 names, phone over 32 or null, missing/over-64 username, password missing or 7 chars (min 8), roleId missing/not a uuid/not a string, hireDate missing/2030-02-30/unpadded'
);

select is(
  pg_temp.create_employee('owner', 'owner', pg_temp.new_employee('{"password": "12345678"}') || jsonb_build_object('username', pg_temp.tok('user') || '_min')) ->> 'username',
  pg_temp.tok('user') || '_min',
  'create: an 8-character password is the minimum accepted (PASSWORD_MIN_LENGTH = 8)'
);

select is(
  pg_temp.create_employee('owner', 'owner', '{"password": "1"}'),
  pg_temp.invalid('firstName'),
  'create validation: the first invalid field in schema order is reported (firstName before password)'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"firstName": " Bea ", "phone": ""}') - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.cid('tgt'),
    'username', pg_temp.tok('user') || '_tgt',
    'firstName', 'Bea',
    'lastName', 'Tester',
    'phone', null,
    'hireDate', '2030-01-05',
    'active', true,
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('rider'), 'name', 'Rider'),
    'createdAt', '2030-01-02T03:04:05.678Z'
  ),
  'update: firstName " Bea " trims to "Bea", phone "" clears to null (phone || null), absent fields and the role keep their values'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('pw'), '{"lastName": "Zed"}') - 'id' - 'updatedAt' - 'createdAt' - 'username',
  jsonb_build_object('firstName', 'Paul', 'lastName', 'Zed', 'phone', null, 'hireDate', '2030-01-05', 'active', true, 'role', jsonb_build_object('id', pg_temp.builtin_role_id('rider'), 'name', 'Rider')),
  'update: only lastName sent -> only lastName changes'
);

update public.employees e set phone = pg_temp.tok('phone') where e.id = pg_temp.cid('pw');

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('pw'), '{"firstName": "Paulo"}') ->> 'phone',
  pg_temp.tok('phone'),
  'update: phone absent (undefined) keeps the stored phone'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"active": false, "hireDate": "2029-12-31", "username": "ignored"}') - 'id' - 'updatedAt' - 'createdAt',
  jsonb_build_object(
    'username', pg_temp.tok('user') || '_tgt',
    'firstName', 'Bea',
    'lastName', 'Tester',
    'phone', null,
    'hireDate', '2029-12-31',
    'active', false,
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('rider'), 'name', 'Rider')
  ),
  'update: active false and hireDate applied, username is not updatable, the role stays rider'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), jsonb_build_object('roleId', pg_temp.builtin_role_id('cashier'))),
  pg_temp.invalid('roleId'),
  'update: roleId is refused (the role changes through set_employee_access) -> 400 field roleId'
);

select is(
  (select e.role_id from public.employees e where e.id = pg_temp.cid('tgt')),
  pg_temp.builtin_role_id('rider'),
  'update: the refused roleId left the role untouched'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('pp2'), '{}') ->> 'updatedAt',
  '2030-02-03T04:05:06.789Z',
  'update: an empty patch changes nothing, so updatedAt stays 2030-02-03T04:05:06.789Z (no-op update, as TS skips it)'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('pp2'), '{"firstName": "Pete"}') ->> 'updatedAt',
  '2030-02-03T04:05:06.789Z',
  'update: setting a field to its current value leaves updatedAt unchanged (MySQL ON UPDATE parity)'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('missing'), '{"firstName": "X"}'),
  pg_temp.not_found(),
  'update: unknown employee id -> 404 not_found "Not found."'
);

select is(
  array[
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '[1]'),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"firstName": null}'),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"lastName": "  "}'),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"phone": 917}'),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), jsonb_build_object('roleId', pg_temp.builtin_role_id('rider'))),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"roleId": null}'),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"active": "yes"}'),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('tgt'), '{"hireDate": "2030-13-01"}'),
    pg_temp.update_employee('owner', 'owner', pg_temp.cid('missing'), '{"active": 1}')
  ],
  array[
    pg_temp.invalid('body'),
    pg_temp.invalid('firstName'),
    pg_temp.invalid('lastName'),
    pg_temp.invalid('phone'),
    pg_temp.invalid('roleId'),
    pg_temp.invalid('roleId'),
    pg_temp.invalid('active'),
    pg_temp.invalid('hireDate'),
    pg_temp.invalid('active')
  ],
  'update validation: non-object body, null/blank names (optional, not nullable), non-string phone, a roleId (valid or null; not updatable here), non-boolean active, bad hireDate; validation runs before the 404 lookup'
);

update public.employees e
set active = false
where e.active
  and e.id <> all (array[pg_temp.cid('owner'), pg_temp.cid('owner2')])
  and app.employee_has_permission(e.id, 'staff.roles');

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('owner2'), '{"active": false}') ->> 'active',
  'false',
  'last owner: with fixture owners Olive and Otto the only active owners, deactivating Otto leaves Olive -> allowed'
);

select is(
  pg_temp.set_access('owner', 'owner', pg_temp.cid('owner'), pg_temp.role_access('cashier')),
  pg_temp.last_owner(),
  'last owner: Olive moving to the cashier role would leave 0 active employees with staff.roles -> 409 employee.last_owner'
);

select is(
  (select e.role_id from public.employees e where e.id = pg_temp.cid('owner')),
  pg_temp.builtin_role_id('owner'),
  'last owner: the refused role change is rolled back, Olive still holds the owner role'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('owner'), '{"active": false}'),
  pg_temp.last_owner(),
  'last owner: Olive deactivating herself would leave 0 active owners -> 409 employee.last_owner'
);

select is(
  pg_temp.set_access('owner', 'owner', pg_temp.cid('owner2'), pg_temp.role_access('cashier')) -> 'role',
  jsonb_build_object('id', pg_temp.builtin_role_id('cashier'), 'name', 'Cashier'),
  'last owner: demoting the inactive owner Otto keeps Olive as the active owner -> allowed'
);

select is(
  pg_temp.set_access('owner', 'owner', pg_temp.cid('owner2'), pg_temp.role_access('owner')) -> 'role',
  jsonb_build_object('id', pg_temp.builtin_role_id('owner'), 'name', 'Owner'),
  'last owner: Otto back to the owner role'
);

select is(
  pg_temp.update_employee('owner', 'owner', pg_temp.cid('owner2'), '{"active": true}') ->> 'active',
  'true',
  'last owner: Otto active again -> 2 active owners'
);

select is(
  pg_temp.set_access('owner', 'owner', pg_temp.cid('owner'), pg_temp.role_access('cashier', 'rider')) -> 'role',
  jsonb_build_object('id', pg_temp.builtin_role_id('cashier'), 'name', 'Cashier'),
  'last owner: Olive dropping the owner role while Otto is an active owner -> allowed'
);

update public.employees e set role_id = pg_temp.builtin_role_id('owner') where e.id = pg_temp.cid('owner');

delete from public.employee_permission_overrides o where o.employee_id = pg_temp.cid('owner');

select is(
  pg_temp.set_password('owner', 'owner', pg_temp.cid('pw'), '{"password": "newpass99"}'),
  '"void"'::jsonb,
  'password: owner sets Paul''s password -> returns void (204 in the api)'
);

select is(
  (
    select count(*)::integer || ':' || bool_and(u.encrypted_password = extensions.crypt('newpass99', u.encrypted_password))::text || ':' || bool_and(u.encrypted_password <> extensions.crypt('pass-pw', u.encrypted_password))::text
    from auth.users u
    where u.id = pg_temp.cid('pw')
  ),
  '1:true:true',
  'password: the same single auth.users row now verifies "newpass99" and no longer "pass-pw"'
);

select is(
  (select count(*)::integer from auth.sessions s where s.user_id = pg_temp.cid('pw')),
  1,
  'password: the existing auth session survives (no global sign-out)'
);

select is(
  (select count(*)::integer from auth.identities i where i.user_id = pg_temp.cid('pw')),
  1,
  'password: the identity row is untouched'
);

select is(
  array[
    pg_temp.set_password('owner', 'owner', pg_temp.cid('missing'), '{"password": "newpass99"}'),
    pg_temp.set_password('owner', 'owner', pg_temp.cid('pw'), '"newpass99"'),
    pg_temp.set_password('owner', 'owner', pg_temp.cid('pw'), '{}'),
    pg_temp.set_password('owner', 'owner', pg_temp.cid('pw'), '{"password": "1234567"}'),
    pg_temp.set_password('owner', 'owner', pg_temp.cid('pw'), '{"password": 12345678}'),
    pg_temp.set_password('owner', 'owner', pg_temp.cid('missing'), '{"password": "short"}')
  ],
  array[
    pg_temp.not_found(),
    pg_temp.invalid('body'),
    pg_temp.invalid('password'),
    pg_temp.invalid('password'),
    pg_temp.invalid('password'),
    pg_temp.invalid('password')
  ],
  'password: unknown id -> 404; non-object body, missing, 7-char or non-string password -> 400; validation before the 404 lookup'
);

insert into ewt_out (label, body)
values (
  'plan',
  pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp'), jsonb_build_object(
    'frequency', 'weekly',
    'rateBasis', 'per_period',
    'baseRate', 60000,
    'quota', 100,
    'incentivePerContainer', 500,
    'deductionCapPct', 12.5,
    'restWeekday', 0,
    'ptoDaysOverride', 5,
    'maxLoanAmountOverride', 30000,
    'effectiveFrom', '2030-07-01',
    'effectiveTo', '2031-01-01'
  ))
);

select is(
  pg_temp.out('plan') - 'id' - 'updatedAt',
  jsonb_build_object(
    'employeeId', pg_temp.cid('pp'),
    'employeeName', 'Pia Tester',
    'frequency', 'weekly',
    'rateBasis', 'per_period',
    'baseRate', 60000,
    'quota', 100,
    'incentivePerContainer', 500,
    'deductionCapPct', 12.50,
    'restWeekday', 0,
    'ptoDaysOverride', 5,
    'maxLoanAmountOverride', 30000,
    'effectiveFrom', '2030-07-01',
    'effectiveTo', null,
    'createdAt', '2030-06-15T04:00:00.000Z'
  ),
  'pay plan: every field stored as sent, effectiveTo always null on create (body effectiveTo ignored), createdAt = business now'
);

select is(
  (select p.effective_to::text from public.pay_plans p where p.id = pg_temp.cid('plan_open')),
  '2030-06-30',
  'pay plan: the open latest plan (from 2030-01-01) is closed the day before the new one, 2030-07-01 - 1 day = 2030-06-30'
);

select is(
  pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp'), pg_temp.new_plan('{"effectiveFrom": "2030-07-01"}')),
  jsonb_build_object('error', 'conflict', 'status', 409, 'message', 'A pay plan already starts on or after this date.', 'details', jsonb_build_object('effectiveFrom', '2030-07-01')),
  'pay plan: latest starts 2030-07-01 >= 2030-07-01 -> 409 conflict with details.effectiveFrom = latest start'
);

select is(
  pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp'), pg_temp.new_plan('{"effectiveFrom": "2030-05-01"}')) -> 'details',
  jsonb_build_object('effectiveFrom', '2030-07-01'),
  'pay plan: a start before the latest (2030-05-01 < 2030-07-01) is also 409 conflict'
);

select is(
  pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"baseRate": 0, "effectiveFrom": "2030-03-01"}')) - 'id' - 'updatedAt' - 'createdAt' - 'employeeId',
  jsonb_build_object(
    'employeeName', 'Pete Tester',
    'frequency', 'daily',
    'rateBasis', 'per_day',
    'baseRate', 0,
    'quota', null,
    'incentivePerContainer', null,
    'deductionCapPct', null,
    'restWeekday', null,
    'ptoDaysOverride', null,
    'maxLoanAmountOverride', null,
    'effectiveFrom', '2030-03-01',
    'effectiveTo', null
  ),
  'pay plan: first plan for an employee, baseRate 0 is allowed (min 0), absent optional fields store null'
);

select is(
  pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp3'), pg_temp.new_plan('{"effectiveFrom": "2030-05-01"}')) ->> 'effectiveFrom',
  '2030-05-01',
  'pay plan: latest plan already closed (2030-01-01..2030-03-31) and starting before 2030-05-01 -> created'
);

select is(
  (select p.effective_to::text from public.pay_plans p where p.id = pg_temp.cid('plan_closed')),
  '2030-03-31',
  'pay plan: a closed latest plan keeps its own effectiveTo (only an open one is closed)'
);

select is(
  pg_temp.create_plan('owner', 'owner', pg_temp.cid('missing'), pg_temp.new_plan('{}')),
  pg_temp.not_found(),
  'pay plan: unknown employee id -> 404 not_found'
);

select is(
  array[
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), '"x"'),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"frequency": "yearly"}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{}') - 'rateBasis'),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"baseRate": -1}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"baseRate": 1.5}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"baseRate": 2147483648}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"baseRate": "100"}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"quota": -1}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"quota": null}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"incentivePerContainer": "5"}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"deductionCapPct": 100.5}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"deductionCapPct": -0.5}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"restWeekday": 7}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"ptoDaysOverride": 1.5}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"maxLoanAmountOverride": -1}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{"effectiveFrom": "2030-02-30"}')),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp2'), pg_temp.new_plan('{}') - 'effectiveFrom'),
    pg_temp.create_plan('owner', 'owner', pg_temp.cid('missing'), pg_temp.new_plan('{"restWeekday": -1}'))
  ],
  array[
    pg_temp.invalid('body'),
    pg_temp.invalid('frequency'),
    pg_temp.invalid('rateBasis'),
    pg_temp.invalid('baseRate'),
    pg_temp.invalid('baseRate'),
    pg_temp.invalid('baseRate'),
    pg_temp.invalid('baseRate'),
    pg_temp.invalid('quota'),
    pg_temp.invalid('quota'),
    pg_temp.invalid('incentivePerContainer'),
    pg_temp.invalid('deductionCapPct'),
    pg_temp.invalid('deductionCapPct'),
    pg_temp.invalid('restWeekday'),
    pg_temp.invalid('ptoDaysOverride'),
    pg_temp.invalid('maxLoanAmountOverride'),
    pg_temp.invalid('effectiveFrom'),
    pg_temp.invalid('effectiveFrom'),
    pg_temp.invalid('restWeekday')
  ],
  'pay plan validation: enums, money ints 0..2147483647, quota int >= 0 and not null, deductionCapPct 0..100, restWeekday 0..6, ptoDaysOverride int, effectiveFrom ISO date; validation before the 404 lookup'
);

select is(
  pg_temp.create_plan('owner', 'owner', pg_temp.cid('pp3'), pg_temp.new_plan('{"deductionCapPct": 100, "restWeekday": 6, "effectiveFrom": "2030-09-01"}')) - array['id', 'updatedAt', 'createdAt', 'employeeId', 'employeeName', 'frequency', 'rateBasis', 'baseRate', 'quota', 'incentivePerContainer', 'ptoDaysOverride', 'maxLoanAmountOverride'],
  jsonb_build_object('deductionCapPct', 100, 'restWeekday', 6, 'effectiveFrom', '2030-09-01', 'effectiveTo', null),
  'pay plan: upper bounds deductionCapPct 100 and restWeekday 6 are accepted'
);

select * from finish();
rollback;
