begin;
create extension if not exists pgtap with schema extensions;

select plan(31);

create temp table gates_fixtures (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null
);

insert into gates_fixtures (label, username)
select fixture.label, 'Gates_' || fixture.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('cashier'), ('dual'), ('noroles'), ('inactive')) as fixture (label);

create function pg_temp.fixture_id(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from gates_fixtures f where f.label = fixture_label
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
      when error_state = 'PGRST' then jsonb_build_object('state', error_state, 'code', error_message::jsonb ->> 'code', 'message', error_message::jsonb ->> 'message', 'status', error_detail::jsonb -> 'status')
      else jsonb_build_object('state', error_state)
    end;
end;
$$;

create function pg_temp.as_definer_caller(p_id uuid, p_role text default null)
returns void
language plpgsql
as $$
begin
  perform pg_temp.as_employee(p_id, p_role);
  set local role postgres;
end;
$$;

grant select on gates_fixtures to authenticated, anon;
grant execute on function pg_temp.fixture_id(text), pg_temp.error_of(text) to authenticated, anon;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.username, f.label from gates_fixtures f loop
    perform app.auth_user_create(fixture.id, fixture.username, 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select f.id, f.username, date '2026-01-05', initcap(f.label), 'Tester', f.label <> 'inactive'
from gates_fixtures f;

insert into public.employee_roles (employee_id, role)
select pg_temp.fixture_id(held.label), held.role::public.role
from (values ('cashier', 'cashier'), ('dual', 'cashier'), ('dual', 'owner'), ('inactive', 'owner')) as held (label, role);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'), 'cashier');

select is(
  pg_temp.error_of($$select app.require_role('owner')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403}'::jsonb,
  'cashier acting as cashier calling require_role(owner) -> auth.role_forbidden / 403 (heldRole cashier is not in allowed [owner], api/src/plugins/auth.ts:50)'
);

select is(
  pg_temp.error_of($$select app.require_role('rider', 'washer')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403}'::jsonb,
  'cashier calling require_role(rider, washer) -> auth.role_forbidden / 403 (cashier is in neither allowed role)'
);

select is(
  pg_temp.error_of($$select app.require_role('owner', 'cashier')$$),
  '{"state":null}'::jsonb,
  'cashier calling require_role(owner, cashier) passes (cashier is in allowed [owner, cashier])'
);

select is(
  (select (a).active_role::text || ':' || (a).name from (select app.require_role('owner', 'cashier') as a) as x),
  'cashier:Cashier Tester',
  'require_role returns the actor: active role cashier, name = first + space + last (api/src/plugins/auth.ts:56)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'), 'owner');

select is(
  pg_temp.error_of($$select app.require_role('owner')$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403}'::jsonb,
  'cashier sending header owner (not held) -> auth.role_not_held / 403 (api/src/plugins/auth.ts:46)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'), 'nonsense');

select is(
  pg_temp.error_of($$select app.require_role('cashier')$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403}'::jsonb,
  'header nonsense (not a held role) -> auth.role_not_held / 403 even though cashier is allowed'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'));

select is(
  pg_temp.error_of($$select app.require_role('cashier')$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403}'::jsonb,
  'no x-active-role header on a role-gated call -> auth.role_not_held / 403 (heldRole undefined, auth.ts:45-47)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'owner');

select is(
  pg_temp.error_of($$select app.require_role('owner')$$),
  '{"state":null}'::jsonb,
  'owner+cashier acting as owner passes require_role(owner)'
);

select is(
  pg_temp.error_of($$select app.require_role('cashier')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403}'::jsonb,
  'owner+cashier acting as owner calling require_role(cashier) -> auth.role_forbidden / 403 (the active role gates, not the held set)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'cashier');

select is(
  pg_temp.error_of($$select app.require_role('owner')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403}'::jsonb,
  'owner+cashier switching to cashier calling require_role(owner) -> auth.role_forbidden / 403'
);

select is(
  (select (a).active_role::text from (select app.require_role('owner', 'cashier') as a) as x),
  'cashier',
  'owner+cashier acting as cashier: require_role(owner, cashier) returns active role cashier, not owner'
);

select is(
  (select array_to_string((app.actor()).roles, ',')),
  'owner,cashier',
  'actor.roles lists every held role in enum order: owner, cashier'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'));

select is(
  (select (app.actor()).active_role::text),
  'owner',
  'no header -> actor falls back to the first held role (enum order: owner before cashier; roles[0], auth.ts:55)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'));

select is(
  (select (app.actor()).active_role::text),
  'cashier',
  'no header, single role cashier -> active role cashier'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'washer');

select is(
  (select (app.actor()).active_role::text),
  'owner',
  'header washer (not held) on an ungated call -> actor falls back to the first held role owner (heldRole ?? roles[0])'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'cashier');

select is(
  (select (app.actor()).active_role::text),
  'cashier',
  'header cashier (held) -> actor active role cashier'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('noroles'));

select is(
  pg_temp.error_of($$select app.actor()$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'active employee holding no role -> unauthorized / 401 (activeRole undefined, auth.ts:56-58)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('inactive'), 'owner');

select is(
  pg_temp.error_of($$select app.actor()$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'inactive employee holding owner -> unauthorized / 401 (employee lookup requires active, auth.ts:38-40)'
);

select is(
  pg_temp.error_of($$select app.require_role('owner')$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'inactive employee on a role-gated call -> unauthorized / 401, before any role check'
);

select pg_temp.as_definer_caller(gen_random_uuid(), 'owner');

select is(
  pg_temp.error_of($$select app.actor()$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'valid-looking token whose employee row does not exist -> unauthorized / 401'
);

select pg_temp.as_postgres();

select is(
  pg_temp.error_of($$select app.actor()$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'no JWT subject (empty claims) -> unauthorized / 401'
);

select pg_temp.as_employee(pg_temp.fixture_id('cashier'), 'cashier');

select is(
  pg_temp.error_of($$select app.require_role('cashier')$$),
  '{"state":"42501"}'::jsonb,
  'authenticated cannot call app.require_role directly (execute revoked): permission denied, 42501'
);

select is(
  pg_temp.error_of($$select app.auth_user_create(gen_random_uuid(), 'x', 'y')$$),
  '{"state":"42501"}'::jsonb,
  'authenticated cannot call app.auth_user_create: permission denied, 42501'
);

select is(
  pg_temp.error_of($$select app.raise_error(400, 'validation', 'x')$$),
  '{"state":"42501"}'::jsonb,
  'authenticated cannot call the internal helper app.raise_error: permission denied, 42501'
);

select is(
  pg_temp.error_of($$select app.has_role('owner')$$),
  '{"state":null}'::jsonb,
  'authenticated can call app.has_role (RLS policies run it as the invoker)'
);

select is(
  pg_temp.error_of($$select app.actor()$$),
  '{"state":null}'::jsonb,
  'authenticated can call app.actor (the api wrappers run it as the invoker)'
);

select pg_temp.as_anon();

select is(
  pg_temp.error_of($$select app.actor()$$),
  '{"state":"42501"}'::jsonb,
  'anon cannot call app.actor: permission denied for schema app, 42501'
);

select is(
  pg_temp.error_of($$select app.has_role('owner')$$),
  '{"state":"42501"}'::jsonb,
  'anon cannot call app.has_role: permission denied, 42501'
);

select is(
  pg_temp.error_of($$select count(*) from public.employees$$),
  '{"state":"42501"}'::jsonb,
  'anon cannot read public.employees: permission denied, 42501'
);

select is(
  pg_temp.error_of($$insert into public.settings (key, value, effective_from) values ('gates_probe', '{}'::jsonb, now())$$),
  '{"state":"42501"}'::jsonb,
  'anon cannot insert into public.settings: permission denied, 42501'
);

select pg_temp.as_employee(pg_temp.fixture_id('dual'), 'owner');

select is(
  pg_temp.error_of($$insert into public.settings (key, value, effective_from) values ('gates_probe', '{}'::jsonb, now())$$),
  '{"state":"42501"}'::jsonb,
  'authenticated owner cannot insert directly into public.settings (SELECT-only grant): permission denied, 42501'
);

select pg_temp.as_postgres();

select * from finish();
rollback;
