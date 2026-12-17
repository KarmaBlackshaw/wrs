begin;
create extension if not exists pgtap with schema extensions;

select plan(34);

create temp table gates_fixtures (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null
);

insert into gates_fixtures (label, username)
select fixture.label, 'Gates_' || fixture.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('cashier'), ('dual'), ('noperms'), ('inactive')) as fixture (label);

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

insert into public.roles (id, name) values ('00000000-0000-4000-a000-0000000000f2', 'Gates no permissions');

insert into public.employees (id, username, hire_date, first_name, last_name, active, role_id)
select
  f.id, f.username, date '2026-01-05', initcap(f.label), 'Tester', f.label <> 'inactive',
  case f.label
    when 'cashier' then pg_temp.builtin_role_id('cashier')
    when 'dual' then pg_temp.role_id_for('cashier', 'owner')
    when 'inactive' then pg_temp.builtin_role_id('owner')
    else '00000000-0000-4000-a000-0000000000f2'::uuid
  end
from gates_fixtures f;

select pg_temp.give_roles(pg_temp.fixture_id('dual'), 'cashier', 'owner');

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'), 'cashier');

select is(
  pg_temp.error_of($$select app.require_permission('staff.view')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403}'::jsonb,
  'cashier acting as cashier calling require_permission(staff.view) -> auth.role_forbidden / 403 (the cashier role does not hold staff.view, api/src/plugins/auth.ts:50)'
);

select is(
  pg_temp.error_of($$select app.require_permission('trips.drive', 'inventory.view')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403}'::jsonb,
  'cashier calling require_permission(trips.drive, inventory.view) -> auth.role_forbidden / 403 (cashier holds neither code)'
);

select is(
  pg_temp.error_of($$select app.require_permission('staff.view', 'sales.counter')$$),
  '{"state":null}'::jsonb,
  'cashier calling require_permission(staff.view, sales.counter) passes (cashier holds one of the codes)'
);

select is(
  (select (a).workspace::text || ':' || (a).name from (select app.require_permission('staff.view', 'sales.counter') as a) as x),
  'cashier:Cashier Tester',
  'require_permission returns the actor: workspace cashier, name = first + space + last (api/src/plugins/auth.ts:56)'
);

select is(
  (select (a).workspace::text from (select app.require_workspace() as a) as x),
  'cashier',
  'require_workspace returns the actor for a valid header with no permission check'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'), 'owner');

select is(
  pg_temp.error_of($$select app.require_permission('staff.view')$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403}'::jsonb,
  'cashier sending header owner (workspace not available) -> auth.role_not_held / 403 (api/src/plugins/auth.ts:46)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'), 'nonsense');

select is(
  pg_temp.error_of($$select app.require_permission('sales.counter')$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403}'::jsonb,
  'header nonsense (not a workspace) -> auth.role_not_held / 403 even though the cashier holds sales.counter'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'));

select is(
  pg_temp.error_of($$select app.require_permission('sales.counter')$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403}'::jsonb,
  'no x-workspace header on a gated call -> auth.role_not_held / 403 (workspace undefined, auth.ts:45-47)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'owner');

select is(
  pg_temp.error_of($$select app.require_permission('staff.view')$$),
  '{"state":null}'::jsonb,
  'owner role plus cashier grants acting as owner passes require_permission(staff.view)'
);

select is(
  pg_temp.error_of($$select app.require_permission('sales.counter')$$),
  '{"state":null}'::jsonb,
  'owner role plus cashier grants acting as owner calling require_permission(sales.counter) passes (DB11: the held permissions gate, not the header workspace)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'cashier');

select is(
  pg_temp.error_of($$select app.require_permission('staff.view')$$),
  '{"state":null}'::jsonb,
  'owner role plus cashier grants switching to cashier calling require_permission(staff.view) passes (DB11: was auth.role_forbidden)'
);

select is(
  (select (a).workspace::text from (select app.require_permission('staff.view', 'sales.counter') as a) as x),
  'cashier',
  'owner role plus cashier grants acting as cashier: require_permission(staff.view, sales.counter) returns workspace cashier, not owner'
);

select is(
  array_to_string(app.workspaces(app.effective_permissions(pg_temp.fixture_id('dual'))), ','),
  'owner,cashier',
  'owner role plus cashier grants: workspaces lists owner, cashier in enum order'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'));

select is(
  (select (app.actor()).workspace::text),
  'owner',
  'no header -> actor falls back to the first available workspace (enum order: owner before cashier, auth.ts:55)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'));

select is(
  (select (app.actor()).workspace::text),
  'cashier',
  'no header, cashier role only -> workspace cashier'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'washer');

select is(
  (select (app.actor()).workspace::text),
  'owner',
  'header washer (maps to staff, not available) on an ungated call -> actor falls back to the first available workspace owner'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('dual'), 'cashier');

select is(
  (select (app.actor()).workspace::text),
  'cashier',
  'header cashier (available) -> actor workspace cashier'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('noperms'));

select is(
  (select (app.actor()).workspace::text),
  null,
  'active employee whose role holds no permissions -> actor with workspace null, no 401 (the 401 is only for no active employee)'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('noperms'), 'cashier');

select is(
  pg_temp.error_of($$select app.require_workspace()$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403}'::jsonb,
  'active employee whose role holds no permissions sending header cashier -> auth.role_not_held / 403 on require_workspace'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('inactive'), 'owner');

select is(
  pg_temp.error_of($$select app.actor()$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'inactive employee holding owner -> unauthorized / 401 (employee lookup requires active, auth.ts:38-40)'
);

select is(
  pg_temp.error_of($$select app.require_permission('staff.view')$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'inactive employee on a gated call -> unauthorized / 401, before any permission check'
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
  pg_temp.error_of($$select app.require_permission('sales.counter')$$),
  '{"state":"42501"}'::jsonb,
  'authenticated cannot call app.require_permission directly (execute revoked): permission denied, 42501'
);

select is(
  pg_temp.error_of($$select app.require_workspace()$$),
  '{"state":"42501"}'::jsonb,
  'authenticated cannot call app.require_workspace directly (execute revoked): permission denied, 42501'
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
  pg_temp.error_of($$select app.has_permission('staff.view')$$),
  '{"state":null}'::jsonb,
  'authenticated can call app.has_permission (RLS policies run it as the invoker)'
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
  pg_temp.error_of($$select app.has_permission('staff.view')$$),
  '{"state":"42501"}'::jsonb,
  'anon cannot call app.has_permission: permission denied, 42501'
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
