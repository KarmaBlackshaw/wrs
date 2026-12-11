begin;
create extension if not exists pgtap with schema extensions;

select plan(35);

create temp table identity_roles (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into identity_roles (label)
values ('empty'), ('unclosed'), ('sales_drive'), ('expense_viewer'), ('payroll_viewer'), ('inventory_viewer'), ('receipts_viewer'), ('receipts_manager');

insert into public.roles (id, name)
select r.id, 'Identity ' || r.label || ' ' || substr(md5(random()::text), 1, 8)
from identity_roles r;

insert into public.role_permissions (role_id, permission)
select r.id, held.permission
from identity_roles r
join (
  values
    ('unclosed', 'staff.roles'),
    ('sales_drive', 'sales.view'),
    ('sales_drive', 'trips.drive'),
    ('expense_viewer', 'expenses.view'),
    ('payroll_viewer', 'payroll.view'),
    ('inventory_viewer', 'inventory.view'),
    ('receipts_viewer', 'receipts.view'),
    ('receipts_manager', 'receipts.view'),
    ('receipts_manager', 'receipts.manage')
) as held (label, permission) on held.label = r.label;

create temp table identity_fixtures (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null,
  role_id uuid not null,
  is_active boolean not null
);

insert into identity_fixtures (label, username, role_id, is_active)
select
  fixture.label,
  'Identity_' || fixture.label || '_' || substr(md5(random()::text), 1, 8),
  coalesce(pg_temp.builtin_role_id(fixture.builtin::public.role), (select r.id from identity_roles r where r.label = fixture.custom)),
  fixture.label <> 'inactive'
from (
  values
    ('owner', 'owner', null),
    ('cashier', 'cashier', null),
    ('dual', 'owner', null),
    ('inactive', 'owner', null),
    ('remove', 'cashier', null),
    ('remove_implied', 'owner', null),
    ('zero', null, 'empty'),
    ('union', null, 'sales_drive'),
    ('grant_closure', null, 'empty'),
    ('unclosed', null, 'unclosed'),
    ('expense_viewer', null, 'expense_viewer'),
    ('payroll_viewer', null, 'payroll_viewer'),
    ('inventory_viewer', null, 'inventory_viewer'),
    ('receipts_viewer', null, 'receipts_viewer'),
    ('receipts_manager', null, 'receipts_manager')
) as fixture (label, builtin, custom);

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.username, f.label from identity_fixtures f loop
    perform app.auth_user_create(fixture.id, fixture.username, 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active, role_id)
select f.id, f.username, date '2026-01-05', initcap(f.label), 'Tester', f.is_active, f.role_id
from identity_fixtures f;

insert into public.employee_permission_overrides (employee_id, permission, effect)
select f.id, override.permission, override.effect::public.permission_effect
from identity_fixtures f
join (
  values
    ('union', 'inventory.logs', 'grant'),
    ('grant_closure', 'payroll.manage', 'grant'),
    ('remove', 'sales.counter', 'remove'),
    ('remove_implied', 'staff.view', 'remove')
) as override (label, permission, effect) on override.label = f.label;

select pg_temp.give_roles((select f.id from identity_fixtures f where f.label = 'dual'), 'owner', 'cashier', 'rider');

create function pg_temp.fixture_id(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from identity_fixtures f where f.label = fixture_label
$$;

create function pg_temp.claim_as(fixture_label text, workspace text)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.fixture_id(fixture_label), 'role', 'authenticated')::text, true);
  perform set_config(
    'request.headers',
    case when workspace is null then '{}' else jsonb_build_object('x-workspace', workspace)::text end,
    true
  );
end;
$$;

create function pg_temp.outcome(fixture_label text, workspace text, expression text)
returns text
language plpgsql
as $$
declare
  result text;
  error_state text;
  error_message text;
  error_detail text;
begin
  perform pg_temp.claim_as(fixture_label, workspace);
  execute 'select (' || expression || ')::text' into result;
  return coalesce(result, 'null');
exception
  when others then
    get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
    return case
      when error_state = 'PGRST' then (error_detail::jsonb ->> 'status') || ' ' || (error_message::jsonb ->> 'code')
      else 'sqlstate ' || error_state
    end;
end;
$$;

create temp table identity_files (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into identity_files (label)
values ('expense'), ('loan'), ('lab'), ('receipt'), ('orphan'), ('unregistered');

insert into public.files (id, original_name, mime, size, uploaded_by)
select
  f.id,
  'identity-' || f.label || '.pdf',
  'application/pdf',
  1,
  pg_temp.fixture_id(case when f.label = 'orphan' then 'cashier' else 'owner' end)
from identity_files f
where f.label <> 'unregistered';

insert into public.expenses (id, category_id, amount, date, paid_by, source, receipt_file_id)
values (
  gen_random_uuid(),
  (select c.id from public.expense_categories c order by c.id limit 1),
  100,
  date '2026-01-05',
  pg_temp.fixture_id('owner'),
  'owner',
  (select f.id from identity_files f where f.label = 'expense')
);

insert into public.loans (id, employee_id, type, principal, status, authorization_file_id)
values (
  gen_random_uuid(),
  pg_temp.fixture_id('payroll_viewer'),
  'advance',
  1000,
  'released',
  (select f.id from identity_files f where f.label = 'loan')
);

insert into public.lab_tests (id, type, date, result, next_due, created_by, file_id)
values (
  gen_random_uuid(),
  'Bacteriological',
  date '2026-01-05',
  'Pass',
  date '2026-02-05',
  pg_temp.fixture_id('owner'),
  (select f.id from identity_files f where f.label = 'lab')
);

insert into public.receipts (file_id, merchant, receipt_date, total, created_by)
values (
  (select f.id from identity_files f where f.label = 'receipt'),
  'Identity Probe',
  date '2026-01-05',
  100,
  pg_temp.fixture_id('owner')
);

create function pg_temp.readable_files(fixture_label text)
returns text[]
language plpgsql
as $$
begin
  perform pg_temp.claim_as(fixture_label, null);
  return array(select f.label from identity_files f where app.can_read_file(f.id) order by f.label);
end;
$$;

grant select on identity_fixtures, identity_files to authenticated;

select is(
  app.effective_permissions(pg_temp.fixture_id('union')),
  array['sales.view', 'trips.drive', 'inventory.logs'],
  'effective_permissions: role set union grants, ordered by sort_order'
);

select is(
  app.effective_permissions(pg_temp.fixture_id('grant_closure')),
  array['payroll.view', 'payroll.manage'],
  'effective_permissions: a granted manage code brings its implied view code'
);

select is(
  app.effective_permissions(pg_temp.fixture_id('unclosed')),
  array['staff.view', 'staff.roles'],
  'effective_permissions: a role set is closed over implies even when stored without the view code'
);

select is(
  app.effective_permissions(pg_temp.fixture_id('remove')),
  array['trips.dispatch', 'inventory.stock', 'inventory.logs', 'expenses.record', 'receivables.collect'],
  'effective_permissions: a remove override drops the code from the role set'
);

select is(
  app.effective_permissions(pg_temp.fixture_id('remove_implied')),
  array[
    'sales.view', 'sales.manage', 'sales.customers_view', 'sales.customers_manage',
    'trips.view', 'trips.manage',
    'inventory.view', 'inventory.manage',
    'expenses.view', 'expenses.manage',
    'receivables.view', 'receivables.manage',
    'reports.view',
    'receipts.view', 'receipts.manage',
    'payroll.view', 'payroll.manage',
    'staff.settings'
  ],
  'effective_permissions: removing staff.view also removes staff.manage and staff.roles, which imply it'
);

select is(
  app.effective_permissions(gen_random_uuid()),
  '{}'::text[],
  'effective_permissions: an unknown employee id has no permissions'
);

select is(
  app.effective_permissions(pg_temp.fixture_id('zero')),
  '{}'::text[],
  'effective_permissions: an employee on a role with no permissions and no overrides has none'
);

select results_eq(
  $$
    select r.builtin_key::text, app.workspaces(array(select rp.permission from public.role_permissions rp where rp.role_id = r.id))
    from public.roles r
    where r.builtin_key is not null
    order by r.builtin_key
  $$,
  $$
    values
      ('owner', '{owner}'::public.workspace[]),
      ('cashier', '{cashier}'::public.workspace[]),
      ('rider', '{rider}'::public.workspace[]),
      ('washer', '{staff}'::public.workspace[]),
      ('helper', '{staff}'::public.workspace[])
  $$,
  'workspaces: Owner -> owner, Cashier -> cashier, Rider -> rider, Washer and Helper -> staff'
);

select is(
  app.workspaces(app.effective_permissions(seed.id(1, 1))),
  '{owner,cashier,rider}'::public.workspace[],
  'workspaces: owner1 (D1) -> owner, cashier, rider; staff is dropped because cashier is offered'
);

select is(
  app.workspaces(app.effective_permissions(seed.id(1, 7))),
  '{cashier,rider}'::public.workspace[],
  'workspaces: employee 7 (D1) -> cashier, rider'
);

select is(
  app.workspaces(app.effective_permissions(pg_temp.fixture_id('zero'))),
  '{}'::public.workspace[],
  'workspaces: no permissions -> no workspace'
);

select is(
  pg_temp.outcome('cashier', null, 'app.require_workspace()'),
  '403 auth.role_not_held',
  'require_workspace: missing x-workspace header -> 403 auth.role_not_held'
);

select is(
  pg_temp.outcome('cashier', 'owner', 'app.require_workspace()'),
  '403 auth.role_not_held',
  'require_workspace: a workspace the employee does not have -> 403 auth.role_not_held'
);

select is(
  pg_temp.outcome('cashier', 'bogus', 'app.require_workspace()'),
  '403 auth.role_not_held',
  'require_workspace: a value that is no workspace -> 403 auth.role_not_held'
);

select is(
  pg_temp.outcome('zero', 'owner', 'app.require_workspace()'),
  '403 auth.role_not_held',
  'require_workspace: a zero-permission employee has no workspace -> 403 auth.role_not_held'
);

select is(
  pg_temp.outcome('inactive', 'owner', 'app.require_workspace()'),
  '401 unauthorized',
  'require_workspace: an inactive employee -> 401 unauthorized'
);

select is(
  pg_temp.outcome('cashier', 'cashier', '(app.require_workspace()).workspace'),
  'cashier',
  'require_workspace: an available workspace passes and returns the actor in it'
);

select is(
  pg_temp.outcome('owner', null, 'app.require_permission(''staff.view'')'),
  '403 auth.role_not_held',
  'require_permission: missing header -> 403 auth.role_not_held even when the code is held'
);

select is(
  pg_temp.outcome('cashier', 'rider', 'app.require_permission(''sales.counter'')'),
  '403 auth.role_not_held',
  'require_permission: unavailable workspace -> 403 auth.role_not_held even when the code is held'
);

select is(
  pg_temp.outcome('zero', 'owner', 'app.require_permission(''sales.view'')'),
  '403 auth.role_not_held',
  'require_permission: zero-permission employee -> 403 auth.role_not_held'
);

select is(
  pg_temp.outcome('cashier', 'cashier', 'app.require_permission(''sales.view'', ''staff.view'')'),
  '403 auth.role_forbidden',
  'require_permission: valid workspace but none of the codes held -> 403 auth.role_forbidden'
);

select is(
  pg_temp.outcome('cashier', 'cashier', '(app.require_permission(''sales.view'', ''sales.counter'')).id'),
  pg_temp.fixture_id('cashier')::text,
  'require_permission: any one held code passes and returns the actor'
);

select is(
  pg_temp.outcome('dual', 'cashier', '(app.require_permission(''staff.roles'')).workspace'),
  'cashier',
  'require_permission (DB11): a held code passes from any of the employee''s workspaces'
);

select is(
  pg_temp.outcome('remove', 'cashier', 'app.require_permission(''sales.counter'')'),
  '403 auth.role_forbidden',
  'require_permission: a removed role code -> 403 auth.role_forbidden'
);

select is(
  pg_temp.outcome('dual', null, '(app.actor()).workspace'),
  'owner',
  'actor: no header falls back to the first available workspace in enum order'
);

select is(
  pg_temp.outcome('dual', 'rider', '(app.actor()).workspace'),
  'rider',
  'actor: an available header workspace wins'
);

select is(
  pg_temp.outcome('cashier', 'owner', '(app.actor()).workspace'),
  'cashier',
  'actor: an unavailable header falls back to the first available workspace'
);

select is(
  pg_temp.outcome('zero', 'owner', '(app.actor()).id::text || '':'' || coalesce((app.actor()).workspace::text, ''none'')'),
  pg_temp.fixture_id('zero')::text || ':none',
  'actor: a zero-permission employee is still the actor, with a null workspace'
);

select is(
  pg_temp.outcome('inactive', 'owner', '(app.actor()).id'),
  '401 unauthorized',
  'actor: an inactive employee -> 401 unauthorized'
);

select results_eq(
  $$
    select viewer.label, pg_temp.readable_files(viewer.label)
    from (
      values ('cashier'), ('expense_viewer'), ('inactive'), ('inventory_viewer'), ('owner'), ('payroll_viewer'), ('receipts_manager'), ('receipts_viewer')
    ) as viewer (label)
    order by viewer.label
  $$,
  $$
    values
      ('cashier', '{}'::text[]),
      ('expense_viewer', array['expense']),
      ('inactive', '{}'::text[]),
      ('inventory_viewer', array['lab']),
      ('owner', array['expense', 'lab', 'loan', 'receipt', 'unregistered']),
      ('payroll_viewer', array['loan']),
      ('receipts_manager', array['receipt', 'unregistered']),
      ('receipts_viewer', array['receipt'])
  $$,
  'can_read_file (DB23): expense -> expenses.view, loan -> payroll.view, lab test -> inventory.view, receipt -> receipts.view, unregistered -> receipts.manage; unreferenced files and inactive employees are denied'
);

select pg_temp.as_employee(pg_temp.fixture_id('cashier'));

select is(
  array(select f.label from public.files x join identity_files f on f.id = x.id order by f.label),
  array['orphan'],
  'files_select: the uploader reads their own file with no view permission'
);

select pg_temp.as_postgres();

select pg_temp.as_employee(pg_temp.fixture_id('expense_viewer'));

select is(
  array(select f.label from public.files x join identity_files f on f.id = x.id order by f.label),
  array['expense'],
  'files_select: an expenses.view holder reads expense receipts only, not other files'
);

select pg_temp.as_postgres();

select lives_ok(
  'select app.assert_admin_remains()',
  'assert_admin_remains: passes while an active employee holds staff.roles'
);

insert into public.employee_permission_overrides (employee_id, permission, effect)
select e.id, 'staff.roles', 'remove'
from public.employees e
where e.active
on conflict (employee_id, permission) do update set effect = excluded.effect;

select is(
  pg_temp.outcome('owner', 'owner', 'app.assert_admin_remains()'),
  '409 employee.last_owner',
  'assert_admin_remains: no active employee holds staff.roles -> 409 employee.last_owner'
);

select throws_like(
  'select app.assert_admin_remains()',
  '%At least one active employee must be able to manage roles.%',
  'assert_admin_remains: the 409 says who must remain'
);

select * from finish();
rollback;
