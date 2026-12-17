begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

create temp table dd_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into dd_ids (label) values (did.label) on conflict do nothing;
  select i.id from dd_ids i where i.label = did.label;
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
  elsif persona = 'postgres' then
    perform pg_temp.as_postgres();
  else
    perform pg_temp.as_employee(pg_temp.did(persona), active_role);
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

create function pg_temp.err(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

create temp table dd_baseline (
  key text primary key,
  val integer not null
);

do $$
declare
  base_dash jsonb;
begin
  perform set_config('wrs.now', '2025-06-16T04:00:00.000Z', true);

  perform app.auth_user_create(pg_temp.did('owner'), 'dd_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('cashier'), 'dd_cashier', 'pass-cashier');
  perform app.auth_user_create(pg_temp.did('rider'), 'dd_rider', 'pass-rider');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active)
  values
    (pg_temp.did('owner'), 'dd_owner', 'Olga', 'Owner', '09170006001', '2019-01-01', true),
    (pg_temp.did('cashier'), 'dd_cashier', 'Cora', 'Cashier', '09170006002', '2019-01-01', true),
    (pg_temp.did('rider'), 'dd_rider', 'Rico', 'Rider', '09170006003', '2019-01-01', true);

  insert into public.employee_roles (employee_id, role)
  values
    (pg_temp.did('owner'), 'owner'),
    (pg_temp.did('owner'), 'cashier'),
    (pg_temp.did('cashier'), 'cashier'),
    (pg_temp.did('rider'), 'rider');

  base_dash := pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()');

  insert into dd_baseline (key, val)
  select a.elem ->> 'kind', (a.elem ->> 'count')::integer
  from jsonb_array_elements(base_dash -> 'alerts') as a (elem);

  insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit, rider_id)
  values
    (pg_temp.did('cust1'), 'DD', 'Customer', '09170006101', '1 DD St', true, 1000000, pg_temp.did('rider'));

  insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash, closed_at, counted_cash, expected_cash, variance)
  values
    (pg_temp.did('ds1'), pg_temp.did('cashier'), '2025-06-15T01:00:00.000Z', 10000, '2025-06-15T09:00:00.000Z', 9700, 10000, -300),
    (pg_temp.did('ds2'), pg_temp.did('cashier'), '2025-06-16T01:00:00.000Z', 10000, null, null, null, null);

  insert into public.trips (id, rider_id, created_by, status, loaded_at, returned_at, cash_remitted, reconciled_by, reconciled_at)
  values
    (pg_temp.did('trip1'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2025-06-15T01:00:00.000Z', '2025-06-15T06:00:00.000Z', 4800, pg_temp.did('owner'), '2025-06-15T07:00:00.000Z'),
    (pg_temp.did('trip2'), pg_temp.did('rider'), pg_temp.did('owner'), 'open', '2025-06-16T01:00:00.000Z', null, null, null, null);

  insert into public.deliveries (id, trip_id, customer_id, payment_type, amount, created_at, voided_at)
  values
    (pg_temp.did('del_cash'), pg_temp.did('trip1'), pg_temp.did('cust1'), 'cash', 5000, '2025-06-15T02:00:00.000Z', null),
    (pg_temp.did('del_cred'), pg_temp.did('trip1'), pg_temp.did('cust1'), 'credit', 7000, '2025-06-15T03:00:00.000Z', null),
    (pg_temp.did('del_void'), pg_temp.did('trip1'), pg_temp.did('cust1'), 'cash', 99000, '2025-06-15T04:00:00.000Z', '2025-06-15T05:00:00.000Z'),
    (pg_temp.did('del_today'), pg_temp.did('trip2'), pg_temp.did('cust1'), 'cash', 2500, '2025-06-16T02:00:00.000Z', null);

  insert into public.walk_in_sales (id, drawer_session_id, customer_id, amount, payment_type, created_at)
  values
    (pg_temp.did('ws1'), pg_temp.did('ds1'), null, 3000, 'cash', '2025-06-15T05:00:00.000Z');

  insert into public.payments (id, customer_id, amount, collected_by, source, drawer_session_id, method, created_at, voided_at)
  values
    (pg_temp.did('pay1'), pg_temp.did('cust1'), 4000, pg_temp.did('cashier'), 'drawer', pg_temp.did('ds1'), 'cash', '2025-06-15T06:00:00.000Z', null),
    (pg_temp.did('pay_void'), pg_temp.did('cust1'), 9000, pg_temp.did('cashier'), 'drawer', pg_temp.did('ds1'), 'cash', '2025-06-15T06:30:00.000Z', '2025-06-15T07:00:00.000Z');

  insert into public.expense_categories (id, name, active)
  values
    (pg_temp.did('cat1'), 'DD Test Expense', true);

  insert into public.expenses (id, category_id, amount, date, paid_by, source, deleted_at)
  values
    (pg_temp.did('exp1'), pg_temp.did('cat1'), 1500, '2025-06-15', pg_temp.did('owner'), 'owner', null),
    (pg_temp.did('exp_del'), pg_temp.did('cat1'), 8000, '2025-06-15', pg_temp.did('owner'), 'owner', '2025-06-15T08:00:00.000Z');

  insert into public.consumables (id, name, unit, kind, reorder_level, interval_liters, interval_days, created_at)
  values
    (pg_temp.did('cons_low'), 'DD Low Stock', 'pcs', 'general', 10, null, null, '2025-06-01T00:00:00.000Z'),
    (pg_temp.did('cons_maint'), 'DD Maint Due', 'pcs', 'maintenance', 0, 1000, 30, '2025-06-01T00:00:00.000Z');

  insert into public.files (id, original_name, mime, size, uploaded_by)
  values
    (pg_temp.did('file1'), 'dd-lab.pdf', 'application/pdf', 100, pg_temp.did('owner'));

  insert into public.lab_tests (id, type, date, result, next_due, created_by, file_id)
  values
    (pg_temp.did('lab_due'), 'DD Coliform', '2025-05-01', 'Pass', '2025-06-10', pg_temp.did('owner'), pg_temp.did('file1'));

  insert into public.shortages (id, employee_id, source, ref_id, cash, containers, created_at)
  values
    (pg_temp.did('sh_open'), pg_temp.did('rider'), 'trip', pg_temp.did('trip1'), 200, 0, '2025-06-15T07:00:00.000Z');

  insert into public.approval_requests (id, kind, customer_id, requested_by, status)
  values
    (pg_temp.did('appr1'), 'waiver', pg_temp.did('cust1'), pg_temp.did('rider'), 'pending');

  insert into public.water_readings (id, tds, ph, at, logged_by)
  values
    (pg_temp.did('wr_bad'), 120.00, 7.00, '2025-06-16T02:00:00.000Z', pg_temp.did('owner')),
    (pg_temp.did('wr_ok'), 8.00, 7.00, '2025-06-16T03:00:00.000Z', pg_temp.did('owner'));
end;
$$;

select is(
  pg_temp.rpc('anon', null, 'select api.list_digest_days()'),
  jsonb_build_object('error', '42501'),
  'api.list_digest_days denies anon'
);

select is(
  pg_temp.rpc('cashier', 'cashier', 'select api.list_digest_days()'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'api.list_digest_days denies cashier'
);

select is(
  pg_temp.rpc('owner', 'cashier', 'select api.get_dashboard()'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'api.get_dashboard enforces activeRole owner'
);

select is(
  pg_temp.rpc('anon', null, 'select api.get_dashboard()'),
  jsonb_build_object('error', '42501'),
  'api.get_dashboard denies anon'
);

select is(
  jsonb_array_length(pg_temp.rpc('owner', 'owner', 'select api.list_digest_days(''{"from":"2025-06-15","to":"2025-06-20"}''::jsonb)')),
  2,
  'api.list_digest_days caps to-date at manila today'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.list_digest_days(''{"from":"2025-06-18","to":"2025-06-20"}''::jsonb)'),
  '[]'::jsonb,
  'api.list_digest_days returns empty array when from is after today'
);

select is(
  (pg_temp.rpc('owner', 'owner', 'select api.list_digest_days(''{"from":"2025-06-15","to":"2025-06-15"}''::jsonb)') -> 0) ->> 'salesCash',
  '8000',
  'digest day salesCash equals non-voided cash sales (5000 delivery + 3000 walk-in)'
);

select is(
  (pg_temp.rpc('owner', 'owner', 'select api.list_digest_days(''{"from":"2025-06-15","to":"2025-06-15"}''::jsonb)') -> 0) ->> 'salesCredit',
  '7000',
  'digest day salesCredit equals non-voided credit sales'
);

select is(
  (pg_temp.rpc('owner', 'owner', 'select api.list_digest_days(''{"from":"2025-06-15","to":"2025-06-15"}''::jsonb)') -> 0) ->> 'collections',
  '4000',
  'digest day collections sums non-voided payments'
);

select is(
  (pg_temp.rpc('owner', 'owner', 'select api.list_digest_days(''{"from":"2025-06-15","to":"2025-06-15"}''::jsonb)') -> 0) ->> 'expenses',
  '1500',
  'digest day expenses sums active expenses'
);

select is(
  (pg_temp.rpc('owner', 'owner', 'select api.list_digest_days(''{"from":"2025-06-15","to":"2025-06-15"}''::jsonb)') -> 0) ->> 'variances',
  '-500',
  'digest day variances combines cashier (-300) and rider (-200) variances'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'today' ->> 'date',
  '2025-06-16',
  'api.get_dashboard today date equals manila today'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'today' ->> 'salesCash',
  '2500',
  'api.get_dashboard today includes today salesCash'
);

select is(
  array(
    select a.elem ->> 'kind'
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'alerts') as a (elem)
  ),
  array['low_stock', 'maintenance_due', 'tests_due', 'open_shortages', 'pending_approvals', 'overdue_customers', 'tds_out_of_range'],
  'api.get_dashboard alerts appear in exact contract order'
);

select is(
  (
    select (a.elem ->> 'count')::integer - (select b.val from dd_baseline b where b.key = 'low_stock')
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'alerts') as a (elem)
    where a.elem ->> 'kind' = 'low_stock'
  ),
  2,
  'api.get_dashboard low_stock alert increments for low-stock consumables'
);

select is(
  (
    select (a.elem ->> 'count')::integer - (select b.val from dd_baseline b where b.key = 'maintenance_due')
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'alerts') as a (elem)
    where a.elem ->> 'kind' = 'maintenance_due'
  ),
  1,
  'api.get_dashboard maintenance_due alert increments for unreplaced maintenance item'
);

select is(
  (
    select (a.elem ->> 'count')::integer - (select b.val from dd_baseline b where b.key = 'tests_due')
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'alerts') as a (elem)
    where a.elem ->> 'kind' = 'tests_due'
  ),
  1,
  'api.get_dashboard tests_due alert increments for overdue lab test'
);

select is(
  (
    select (a.elem ->> 'count')::integer - (select b.val from dd_baseline b where b.key = 'open_shortages')
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'alerts') as a (elem)
    where a.elem ->> 'kind' = 'open_shortages'
  ),
  1,
  'api.get_dashboard open_shortages alert increments for undeducted undismissed shortage'
);

select is(
  (
    select (a.elem ->> 'count')::integer - (select b.val from dd_baseline b where b.key = 'pending_approvals')
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'alerts') as a (elem)
    where a.elem ->> 'kind' = 'pending_approvals'
  ),
  1,
  'api.get_dashboard pending_approvals alert increments for pending approval request'
);

select is(
  (
    select (a.elem ->> 'count')::integer - (select b.val from dd_baseline b where b.key = 'tds_out_of_range')
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()') -> 'alerts') as a (elem)
    where a.elem ->> 'kind' = 'tds_out_of_range'
  ),
  1,
  'api.get_dashboard tds_out_of_range counts only today out-of-range water readings'
);

select is(
  position('+00:00' in pg_temp.rpc('owner', 'owner', 'select api.get_dashboard()')::text),
  0,
  'api.get_dashboard emits no +00:00'
);

select is(
  has_function_privilege('authenticated', 'app.digest_day(date)', 'execute'),
  false,
  'authenticated cannot execute internal app.digest_day'
);

select * from finish();
rollback;
