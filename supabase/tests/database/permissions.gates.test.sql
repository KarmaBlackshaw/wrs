begin;
create extension if not exists pgtap with schema extensions;

select plan(113);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);
select set_config('gate.sfx', substr(md5(random()::text), 1, 8), true);

create temp table gate_cases (
  code text primary key,
  allowed_call text not null,
  sibling text not null,
  sibling_call text not null,
  rls_table text not null
);

insert into gate_cases (code, allowed_call, sibling, sibling_call, rls_table)
values
  ('sales.view', 'select api.list_drawer_sessions()', 'sales.counter', 'select api.get_current_drawer()', 'drawer_sessions'),
  ('sales.manage', 'select api.approve_void(gen_random_uuid())', 'sales.counter', 'select api.get_current_drawer()', 'voids'),
  ('sales.counter', 'select api.get_current_drawer()', 'sales.view', 'select api.list_drawer_sessions()', 'customers'),
  ('sales.customers_view', 'select api.list_customers()', 'sales.view', 'select api.list_drawer_sessions()', 'customer_prices'),
  ('sales.customers_manage', 'select api.approve_customer(gen_random_uuid())', 'sales.view', 'select api.list_drawer_sessions()', 'customer_ownerships'),
  ('trips.view', 'select api.list_trips()', 'trips.drive', 'select api.pull_snapshot()', 'trips'),
  ('trips.manage', 'select api.accept_sync_conflict(gen_random_uuid())', 'trips.dispatch', 'select api.load_out_trip(''{}'')', 'sync_conflicts'),
  ('trips.dispatch', 'select api.load_out_trip(''{}'')', 'trips.drive', 'select api.pull_snapshot()', 'deliveries'),
  ('trips.drive', 'select api.pull_snapshot()', 'trips.dispatch', 'select api.load_out_trip(''{}'')', 'customers'),
  ('inventory.view', 'select api.list_counts()', 'inventory.logs', 'select api.create_meter_reading(''{}'')', 'suppliers'),
  ('inventory.manage', 'select api.create_supplier(''{}'')', 'inventory.stock', 'select api.create_counts(''{}'')', 'purchase_orders'),
  ('inventory.stock', 'select api.create_counts(''{}'')', 'inventory.logs', 'select api.create_meter_reading(''{}'')', 'container_counts'),
  ('inventory.logs', 'select api.list_meter_readings()', 'inventory.stock', 'select api.create_counts(''{}'')', 'meter_readings'),
  ('expenses.view', 'select api.list_expenses()', 'expenses.record', 'select api.create_expense(''{}'')', 'expenses'),
  ('expenses.manage', 'select api.delete_expense(gen_random_uuid())', 'sales.counter', 'select api.get_current_drawer()', 'expense_categories'),
  ('expenses.record', 'select api.list_expense_categories()', 'receivables.collect', 'select api.create_payment(''{}'')', 'expense_categories'),
  ('receivables.view', 'select api.list_receivables()', 'expenses.record', 'select api.list_expense_categories()', 'payments'),
  ('receivables.manage', 'select api.record_receivable_payment(''{}'')', 'expenses.record', 'select api.list_expense_categories()', 'payments'),
  ('receivables.collect', 'select api.create_payment(''{}'')', 'expenses.record', 'select api.list_expense_categories()', 'payments'),
  ('reports.view', 'select api.get_dashboard()', 'receipts.view', 'select api.list_receipts()', 'consumables'),
  ('receipts.view', 'select api.list_receipts()', 'reports.view', 'select api.get_dashboard()', 'receipt_categories'),
  ('receipts.manage', 'select api.delete_receipt_tag(gen_random_uuid())', 'reports.view', 'select api.get_dashboard()', 'receipt_tags'),
  ('payroll.view', 'select api.list_loans()', 'staff.view', 'select api.list_employees()', 'pay_runs'),
  ('payroll.manage', 'select api.reject_loan(gen_random_uuid(), ''{}'')', 'staff.view', 'select api.list_employees()', 'loans'),
  ('staff.view', 'select api.list_employees()', 'payroll.view', 'select api.list_loans()', 'employee_permission_overrides'),
  ('staff.manage', 'select api.set_employee_password(gen_random_uuid(), ''{}'')', 'payroll.view', 'select api.list_loans()', 'employee_permission_overrides'),
  ('staff.roles', 'select api.create_role(''{}'')', 'payroll.view', 'select api.list_loans()', 'employee_permission_overrides'),
  ('staff.settings', 'select api.list_settings()', 'staff.view', 'select api.list_employees()', 'settings');

create temp table gate_people (
  code text primary key,
  id uuid not null default gen_random_uuid(),
  role_id uuid not null default gen_random_uuid(),
  username text not null
);

insert into gate_people (code, username)
select p.code, 'Gate_' || replace(p.code, '.', '_') || '_' || current_setting('gate.sfx')
from public.permissions p;

create function pg_temp.holder(code text)
returns uuid
language sql
stable
as $$
  select p.id from gate_people p where p.code = holder.code
$$;

create function pg_temp.call_as(employee_id uuid, workspace text, statement text)
returns jsonb
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
  result jsonb := '{}'::jsonb;
begin
  perform pg_temp.as_employee(employee_id, workspace);

  begin
    execute statement;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then jsonb_build_object('error', error_message::jsonb ->> 'code', 'status', (error_detail::jsonb ->> 'status')::int)
        else jsonb_build_object('error', error_state)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.visible_rows(employee_id uuid, table_name text)
returns bigint
language plpgsql
as $$
declare
  row_count bigint;
begin
  perform pg_temp.as_employee(employee_id);

  execute format('select count(*) from public.%I', table_name) into row_count;

  perform pg_temp.as_postgres();

  return row_count;
end;
$$;

create function pg_temp.total_rows(table_name text)
returns bigint
language plpgsql
as $$
declare
  row_count bigint;
begin
  execute format('select count(*) from public.%I', table_name) into row_count;

  return row_count;
end;
$$;

do $$
declare
  person record;
begin
  for person in select p.id, p.username from gate_people p loop
    perform app.auth_user_create(person.id, person.username, 'pass-' || person.username);
  end loop;
end
$$;

insert into public.roles (id, name)
select p.role_id, 'Gate ' || p.code || ' ' || current_setting('gate.sfx')
from gate_people p;

insert into public.role_permissions (role_id, permission)
select p.role_id, p.code
from gate_people p;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id)
select p.id, p.username, date '2026-01-05', 'Gate', p.code, p.role_id
from gate_people p;

select set_eq(
  $$select c.code from gate_cases c$$,
  $$select p.code from public.permissions p$$,
  'every permission code has exactly one gate row'
);

select isnt(
  pg_temp.call_as(pg_temp.holder(c.code), p.workspace::text, c.allowed_call) ->> 'status',
  '403',
  format('%s only, in the %s workspace: %s is not refused 403', c.code, p.workspace, c.allowed_call)
)
from gate_cases c
join public.permissions p on p.code = c.code
order by p.sort_order;

select is(
  pg_temp.call_as(pg_temp.holder(c.code), p.workspace::text, c.sibling_call),
  '{"error": "auth.role_forbidden", "status": 403}'::jsonb,
  format('%s only: %s (gated by %s) -> 403 auth.role_forbidden', c.code, c.sibling_call, c.sibling)
)
from gate_cases c
join public.permissions p on p.code = c.code
order by p.sort_order;

select ok(
  counts.total > 0 and counts.visible = counts.total,
  format('%s only: RLS shows every row of %s (%s of %s)', counts.code, counts.rls_table, counts.visible, counts.total)
)
from (
  select
    c.code,
    c.rls_table,
    p.sort_order,
    pg_temp.visible_rows(pg_temp.holder(c.code), c.rls_table) as visible,
    pg_temp.total_rows(c.rls_table) as total
  from gate_cases c
  join public.permissions p on p.code = c.code
) counts
order by counts.sort_order;

select is(
  pg_temp.visible_rows(pg_temp.holder(c.sibling), c.rls_table),
  0::bigint,
  format('%s only: RLS shows no row of %s (the %s gate)', c.sibling, c.rls_table, c.code)
)
from gate_cases c
join public.permissions p on p.code = c.code
order by p.sort_order;

select * from finish();
rollback;
