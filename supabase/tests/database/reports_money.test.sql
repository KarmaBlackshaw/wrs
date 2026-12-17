begin;
create extension if not exists pgtap with schema extensions;

select plan(26);

create temp table rm_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into rm_ids (label) values (did.label) on conflict do nothing;
  select i.id from rm_ids i where i.label = did.label;
$$;

do $$
begin
  perform set_config('wrs.now', '2020-07-20T04:00:00.000Z', true);

  perform app.auth_user_create(pg_temp.did('owner'), 'rm_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('cashier'), 'rm_cashier', 'pass-cashier');
  perform app.auth_user_create(pg_temp.did('rider'), 'rm_rider', 'pass-rider');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active)
  values
    (pg_temp.did('owner'), 'rm_owner', 'Olga', 'Owner', '09170002001', '2019-01-01', true),
    (pg_temp.did('cashier'), 'rm_cashier', 'Cora', 'Cashier', '09170002002', '2019-01-01', true),
    (pg_temp.did('rider'), 'rm_rider', 'Rico', 'Rider', '09170002003', '2019-01-01', true);

  insert into public.employee_roles (employee_id, role)
  values
    (pg_temp.did('owner'), 'owner'),
    (pg_temp.did('cashier'), 'cashier'),
    (pg_temp.did('rider'), 'rider');

  insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit)
  values
    (pg_temp.did('cust1'), 'Ana', 'Santos', '09170002101', '1 RM St', true, 1000000);

  insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash, closed_at, counted_cash, expected_cash, variance)
  values
    (pg_temp.did('ds_closed_var'), pg_temp.did('cashier'), '2020-06-12T01:00:00.000Z', 10000, '2020-06-12T09:00:00.000Z', 9500, 10000, -500),
    (pg_temp.did('ds_closed_ok'), pg_temp.did('cashier'), '2020-07-05T01:00:00.000Z', 10000, '2020-07-05T09:00:00.000Z', 10000, 10000, 0),
    (pg_temp.did('ds_open'), pg_temp.did('cashier'), '2020-06-15T01:00:00.000Z', 10000, null, null, null, null);

  insert into public.trips (id, rider_id, created_by, status, loaded_at)
  values
    (pg_temp.did('trip1'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2020-06-12T01:00:00.000Z'),
    (pg_temp.did('trip2'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2020-07-05T01:00:00.000Z');

  insert into public.deliveries (id, trip_id, customer_id, payment_type, amount, created_at, voided_at)
  values
    (pg_temp.did('del_ok'), pg_temp.did('trip1'), pg_temp.did('cust1'), 'cash', 12000, '2020-06-12T02:00:00.000Z', null),
    (pg_temp.did('del_pending'), pg_temp.did('trip1'), pg_temp.did('cust1'), 'credit', 8000, '2020-06-12T03:00:00.000Z', null),
    (pg_temp.did('del_voided'), pg_temp.did('trip1'), pg_temp.did('cust1'), 'cash', 99000, '2020-06-12T04:00:00.000Z', '2020-06-12T05:00:00.000Z'),
    (pg_temp.did('del_jul'), pg_temp.did('trip2'), pg_temp.did('cust1'), 'cash', 5000, '2020-07-05T02:00:00.000Z', null);

  insert into public.voids (id, ref_type, ref_id, reason, requested_by, status, amount)
  values
    (pg_temp.did('void_pending'), 'delivery', pg_temp.did('del_pending'), 'Wrong qty', pg_temp.did('rider'), 'pending', 8000);

  insert into public.walk_in_sales (id, drawer_session_id, customer_id, amount, payment_type, created_at)
  values
    (pg_temp.did('ws_anon'), pg_temp.did('ds_closed_var'), null, 3000, 'cash', '2020-06-12T05:00:00.000Z'),
    (pg_temp.did('ws_before'), pg_temp.did('ds_closed_var'), null, 4000, 'cash', '2020-06-05T05:00:00.000Z');

  insert into public.expense_categories (id, name, active)
  values
    (pg_temp.did('cat_fuel'), 'RM Test Fuel', true);

  insert into public.expenses (id, category_id, amount, date, paid_by, source, note, deleted_at, created_at)
  values
    (pg_temp.did('exp_jun'), pg_temp.did('cat_fuel'), 10000, '2020-06-14', pg_temp.did('owner'), 'owner', 'June diesel', null, '2020-06-14T02:00:00.000Z'),
    (pg_temp.did('exp_jun_del'), pg_temp.did('cat_fuel'), 50000, '2020-06-14', pg_temp.did('owner'), 'owner', 'Deleted', '2020-06-14T03:00:00.000Z', '2020-06-14T02:30:00.000Z'),
    (pg_temp.did('exp_jul'), pg_temp.did('cat_fuel'), 20000, '2020-07-06', pg_temp.did('cashier'), 'drawer', 'July diesel', null, '2020-07-06T02:00:00.000Z');

  insert into public.pay_runs (id, frequency, period_start, period_end, status, finalized_by, finalized_at)
  values
    (pg_temp.did('pr_final'), 'weekly', '2020-06-08', '2020-06-14', 'finalized', pg_temp.did('owner'), '2020-06-15T02:00:00.000Z'),
    (pg_temp.did('pr_draft'), 'weekly', '2020-06-15', '2020-06-21', 'draft', null, null);

  insert into public.pay_lines (run_id, employee_id, days_worked, delivered, base, incentive, adjustments, deductions, net)
  values
    (
      pg_temp.did('pr_final'), pg_temp.did('rider'), 5, 100, 250000, 5000, 0,
      jsonb_build_array(jsonb_build_object('kind', 'shortage', 'amount', 15000, 'refId', null, 'note', null)),
      240000
    ),
    (
      pg_temp.did('pr_final'), pg_temp.did('cashier'), 6, 0, 300000, 0, 0, '[]'::jsonb, 300000
    ),
    (
      pg_temp.did('pr_draft'), pg_temp.did('rider'), 5, 50, 250000, 0, 0, '[]'::jsonb, 250000
    );
end;
$$;

select is(
  jsonb_array_length(app.report_sales('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows'),
  4,
  'report_sales includes deliveries and walk-ins within range including voided'
);

select is(
  (app.report_sales('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 0) ->> 'customer',
  'Walk-in customer',
  'report_sales labels anonymous walk-in customer'
);

select is(
  (app.report_sales('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 1) ->> 'status',
  'Voided',
  'report_sales marks voided sale as Voided'
);

select is(
  (app.report_sales('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 2) ->> 'status',
  'Void pending',
  'report_sales marks sale with pending void as Void pending'
);

select is(
  (app.report_sales('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 3) ->> 'status',
  'Completed',
  'report_sales marks normal sale as Completed'
);

select is(
  app.report_sales_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb),
  jsonb_build_object('slug', 'sales', 'value', 23000, 'count', 3, 'tone', 'default'),
  'report_sales_summary excludes voided sales'
);

select is(
  jsonb_array_length(app.report_expenses('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows'),
  1,
  'report_expenses excludes soft-deleted rows'
);

select is(
  (app.report_expenses('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 0) ->> 'source',
  'Owner',
  'report_expenses formats expense source label'
);

select is(
  app.report_expenses_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb),
  jsonb_build_object('slug', 'expenses', 'value', 10000, 'count', 1, 'tone', 'default'),
  'report_expenses_summary sums active expenses in range'
);

select is(
  app.report_monthly_profit('{"from":"2020-06-10","to":"2020-07-15"}'::jsonb) -> 'rows',
  jsonb_build_array(
    jsonb_build_object('month', '2020-06', 'sales', 23000, 'expenses', 10000, 'profit', 13000),
    jsonb_build_object('month', '2020-07', 'sales', 5000, 'expenses', 20000, 'profit', -15000)
  ),
  'report_monthly_profit clamps partial months and computes profit per month'
);

select is(
  app.report_monthly_profit_summary('{"from":"2020-06-10","to":"2020-07-15"}'::jsonb),
  jsonb_build_object('slug', 'monthly-profit', 'value', -2000, 'count', 2, 'tone', 'warn'),
  'report_monthly_profit_summary warns when total profit is negative'
);

select is(
  app.report_monthly_profit_summary('{"from":"2020-06-10","to":"2020-06-30"}'::jsonb),
  jsonb_build_object('slug', 'monthly-profit', 'value', 13000, 'count', 1, 'tone', 'default'),
  'report_monthly_profit_summary uses default tone when profit is non-negative'
);

select is(
  jsonb_array_length(app.report_cashier_variance('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows'),
  2,
  'report_cashier_variance includes open and closed drawer sessions'
);

select is(
  (app.report_cashier_variance('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 1) ->> 'variance',
  '-500',
  'report_cashier_variance reports session variance'
);

select is(
  app.report_cashier_variance_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb),
  jsonb_build_object('slug', 'cashier-variance', 'value', -500, 'count', 1, 'tone', 'warn'),
  'report_cashier_variance_summary counts closed sessions and warns on nonzero variance'
);

select is(
  app.report_cashier_variance_summary('{"from":"2020-07-01","to":"2020-07-10"}'::jsonb),
  jsonb_build_object('slug', 'cashier-variance', 'value', 0, 'count', 1, 'tone', 'default'),
  'report_cashier_variance_summary uses default tone when variance is zero'
);

select is(
  jsonb_array_length(app.report_payroll_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows'),
  2,
  'report_payroll_summary returns lines from overlapping finalized runs only'
);

select is(
  (app.report_payroll_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 0) ->> 'employee',
  'Cora Cashier',
  'report_payroll_summary orders employees by last name within run'
);

select is(
  (app.report_payroll_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 1) ->> 'deductions',
  '15000',
  'report_payroll_summary sums deduction amounts'
);

select is(
  (app.report_payroll_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb) -> 'rows' -> 1) ->> 'period',
  '2020-06-08 - 2020-06-14',
  'report_payroll_summary formats period range'
);

select is(
  app.report_payroll_summary_summary('{"from":"2020-06-10","to":"2020-06-20"}'::jsonb),
  jsonb_build_object('slug', 'payroll-summary', 'value', 540000, 'count', 2, 'tone', 'default'),
  'report_payroll_summary_summary sums net across finalized lines'
);

select is(
  has_function_privilege('authenticated', 'app.report_sales(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_sales'
);

select is(
  has_function_privilege('authenticated', 'app.report_expenses(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_expenses'
);

select is(
  has_function_privilege('authenticated', 'app.report_monthly_profit(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_monthly_profit'
);

select is(
  has_function_privilege('authenticated', 'app.report_cashier_variance(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_cashier_variance'
);

select is(
  has_function_privilege('authenticated', 'app.report_payroll_summary(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_payroll_summary'
);

select * from finish();
rollback;
