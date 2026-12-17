begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

create temp table rp_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into rp_ids (label) values (did.label) on conflict do nothing;
  select i.id from rp_ids i where i.label = did.label;
$$;

do $$
begin
  perform set_config('wrs.now', '2020-06-30T04:00:00.000Z', true);

  perform app.auth_user_create(pg_temp.did('owner'), 'rp_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('rider'), 'rp_rider', 'pass-rider');
  perform app.auth_user_create(pg_temp.did('cashier'), 'rp_cashier', 'pass-cashier');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active)
  values
    (pg_temp.did('owner'), 'rp_owner', 'Olga', 'Owner', '09170003001', '2019-01-01', true),
    (pg_temp.did('rider'), 'rp_rider', 'Rico', 'Rider', '09170003002', '2019-01-01', true),
    (pg_temp.did('cashier'), 'rp_cashier', 'Cora', 'Cashier', '09170003003', '2019-01-01', true);

  insert into public.employee_roles (employee_id, role)
  values
    (pg_temp.did('owner'), 'owner'),
    (pg_temp.did('rider'), 'rider'),
    (pg_temp.did('cashier'), 'cashier');

  insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit)
  values
    (pg_temp.did('cust1'), 'RP', 'Customer', '09170003101', '1 RP St', true, 1000000);

  insert into public.products (id, name, kind, container_type, active)
  values
    (pg_temp.did('prod_round'), 'RP Round', 'refill', 'round', true);

  insert into public.trips (id, rider_id, created_by, status, loaded_at, returned_at, cash_remitted, reconciled_by, reconciled_at)
  values
    (pg_temp.did('trip_var'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2020-06-10T01:00:00.000Z', '2020-06-10T06:00:00.000Z', 9000, pg_temp.did('owner'), '2020-06-10T07:00:00.000Z'),
    (pg_temp.did('trip_ok'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2020-06-20T01:00:00.000Z', '2020-06-20T06:00:00.000Z', 5000, pg_temp.did('owner'), '2020-06-20T07:00:00.000Z');

  insert into public.trip_lines (trip_id, product_id, loaded, returned_full, returned_empty)
  values
    (pg_temp.did('trip_var'), pg_temp.did('prod_round'), 20, 5, 14),
    (pg_temp.did('trip_ok'), pg_temp.did('prod_round'), 10, 0, 10);

  insert into public.deliveries (id, trip_id, customer_id, payment_type, amount, created_at, voided_at)
  values
    (pg_temp.did('del_var'), pg_temp.did('trip_var'), pg_temp.did('cust1'), 'cash', 10000, '2020-06-10T02:00:00.000Z', null),
    (pg_temp.did('del_void'), pg_temp.did('trip_var'), pg_temp.did('cust1'), 'cash', 4000, '2020-06-10T03:00:00.000Z', '2020-06-10T03:30:00.000Z'),
    (pg_temp.did('del_ok'), pg_temp.did('trip_ok'), pg_temp.did('cust1'), 'cash', 5000, '2020-06-20T02:00:00.000Z', null);

  insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
  values
    (pg_temp.did('del_var'), pg_temp.did('prod_round'), 15, 667),
    (pg_temp.did('del_void'), pg_temp.did('prod_round'), 4, 1000),
    (pg_temp.did('del_ok'), pg_temp.did('prod_round'), 10, 500);

  insert into public.pay_runs (id, frequency, period_start, period_end, status, finalized_by, finalized_at)
  values
    (pg_temp.did('run_1'), 'weekly', '2020-06-08', '2020-06-14', 'finalized', pg_temp.did('owner'), '2020-06-15T02:00:00.000Z'),
    (pg_temp.did('run_2'), 'weekly', '2020-06-15', '2020-06-21', 'finalized', pg_temp.did('owner'), '2020-06-22T02:00:00.000Z');

  insert into public.shortages (id, employee_id, source, ref_id, cash, containers, excluded_run_id, deducted_run_id, dismissed_at, created_at)
  values
    (pg_temp.did('sh_pend'), pg_temp.did('rider'), 'trip', pg_temp.did('trip_var'), 1000, 1, null, null, null, '2020-06-10T07:00:00.000Z'),
    (pg_temp.did('sh_excl'), pg_temp.did('rider'), 'trip', pg_temp.did('trip_var'), 500, 0, pg_temp.did('run_1'), null, null, '2020-06-11T07:00:00.000Z'),
    (pg_temp.did('sh_ded'), pg_temp.did('cashier'), 'drawer', pg_temp.did('trip_var'), 2000, 0, null, pg_temp.did('run_1'), null, '2020-06-12T07:00:00.000Z'),
    (pg_temp.did('sh_dism'), pg_temp.did('cashier'), 'drawer', pg_temp.did('trip_ok'), 300, 0, null, null, '2020-06-20T08:00:00.000Z', '2020-06-20T07:00:00.000Z');

  insert into public.loans (id, employee_id, type, principal, rate_pct, status, approved_by, released_at, created_at)
  values
    (pg_temp.did('loan_open'), pg_temp.did('rider'), 'loan', 100000, 0, 'released', pg_temp.did('owner'), '2020-06-05T02:00:00.000Z', '2020-06-05T01:00:00.000Z'),
    (pg_temp.did('loan_paid'), pg_temp.did('cashier'), 'advance', 40000, 0, 'paid', pg_temp.did('owner'), '2020-06-06T02:00:00.000Z', '2020-06-06T01:00:00.000Z'),
    (pg_temp.did('loan_unreleased'), pg_temp.did('cashier'), 'loan', 50000, 0, 'requested', null, null, '2020-06-07T01:00:00.000Z');

  insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid, pay_run_id)
  values
    (pg_temp.did('loan_open'), 1, '2020-06-14', 40000, 0, true, pg_temp.did('run_1')),
    (pg_temp.did('loan_open'), 2, '2020-06-21', 30000, 0, true, pg_temp.did('run_2')),
    (pg_temp.did('loan_open'), 3, '2020-06-28', 30000, 0, false, null),
    (pg_temp.did('loan_paid'), 1, '2020-06-14', 40000, 0, true, pg_temp.did('run_1'));
end;
$$;

select is(
  jsonb_array_length(app.report_rider_reconciliation('{"from":"2020-06-09","to":"2020-06-11"}'::jsonb) -> 'rows'),
  1,
  'report_rider_reconciliation filters trips by loaded_at range'
);

select is(
  (app.report_rider_reconciliation('{"from":"2020-06-09","to":"2020-06-11"}'::jsonb) -> 'rows' -> 0) ->> 'delivered',
  '15',
  'report_rider_reconciliation excludes voided delivery lines from delivered total'
);

select is(
  (app.report_rider_reconciliation('{"from":"2020-06-09","to":"2020-06-11"}'::jsonb) -> 'rows' -> 0) ->> 'loaded',
  '20',
  'report_rider_reconciliation aggregates trip_lines loaded'
);

select is(
  (app.report_rider_reconciliation('{"from":"2020-06-09","to":"2020-06-11"}'::jsonb) -> 'rows' -> 0) ->> 'cashVariance',
  '-1000',
  'report_rider_reconciliation reports trip cashVariance'
);

select is(
  app.report_rider_reconciliation_summary('{"from":"2020-06-09","to":"2020-06-11"}'::jsonb),
  jsonb_build_object('slug', 'rider-reconciliation', 'value', -1000, 'count', 1, 'tone', 'warn'),
  'report_rider_reconciliation_summary warns when variance is nonzero'
);

select is(
  app.report_rider_reconciliation_summary('{"from":"2020-06-19","to":"2020-06-21"}'::jsonb),
  jsonb_build_object('slug', 'rider-reconciliation', 'value', 0, 'count', 1, 'tone', 'default'),
  'report_rider_reconciliation_summary uses default tone when variance is zero'
);

select is(
  array(
    select elem ->> 'status'
    from jsonb_array_elements(app.report_shortages('{"from":"2020-06-09","to":"2020-06-21"}'::jsonb) -> 'rows') as elem
  ),
  array['Dismissed', 'Deducted', 'Excluded', 'Pending'],
  'report_shortages classifies Dismissed, Deducted, Excluded, Pending ordered desc'
);

select is(
  (app.report_shortages('{"from":"2020-06-09","to":"2020-06-21"}'::jsonb) -> 'rows' -> 3) ->> 'source',
  'Trip',
  'report_shortages formats shortage source label'
);

select is(
  app.report_shortages_summary('{"from":"2020-06-09","to":"2020-06-21"}'::jsonb),
  jsonb_build_object('slug', 'shortages', 'value', 2, 'count', 4, 'tone', 'warn'),
  'report_shortages_summary counts pending shortages and warns when > 0'
);

select is(
  app.report_shortages_summary('{"from":"2020-06-19","to":"2020-06-21"}'::jsonb),
  jsonb_build_object('slug', 'shortages', 'value', 0, 'count', 1, 'tone', 'default'),
  'report_shortages_summary uses default tone when zero pending'
);

select is(
  jsonb_array_length(app.report_loan_balances('{"from":"2020-06-01","to":"2020-06-14"}'::jsonb) -> 'rows'),
  2,
  'report_loan_balances includes loans released before end of to-date and ignores installments finalized later'
);

select is(
  (app.report_loan_balances('{"from":"2020-06-01","to":"2020-06-14"}'::jsonb) -> 'rows' -> 1) ->> 'balance',
  '100000',
  'report_loan_balances before run_1 finalization keeps full principal balance'
);

select is(
  jsonb_array_length(app.report_loan_balances('{"from":"2020-06-01","to":"2020-06-16"}'::jsonb) -> 'rows'),
  1,
  'report_loan_balances drops fully paid loans once paid installment run is finalized'
);

select is(
  (app.report_loan_balances('{"from":"2020-06-01","to":"2020-06-16"}'::jsonb) -> 'rows' -> 0) ->> 'balance',
  '60000',
  'report_loan_balances subtracts only installments finalized before end of range'
);

select is(
  (app.report_loan_balances('{"from":"2020-06-01","to":"2020-06-25"}'::jsonb) -> 'rows' -> 0) ->> 'balance',
  '30000',
  'report_loan_balances subtracts second paid installment after run_2 finalization'
);

select is(
  app.report_loan_balances_summary('{"from":"2020-06-01","to":"2020-06-25"}'::jsonb),
  jsonb_build_object('slug', 'loan-balances', 'value', 30000, 'count', 1, 'tone', 'default'),
  'report_loan_balances_summary sums remaining balances'
);

select is(
  app.report_loan_balances_summary('{"from":"2020-06-01","to":"2020-06-14"}'::jsonb),
  jsonb_build_object('slug', 'loan-balances', 'value', 140000, 'count', 2, 'tone', 'default'),
  'report_loan_balances_summary reflects historical as-of balances'
);

select is(
  has_function_privilege('authenticated', 'app.report_rider_reconciliation(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_rider_reconciliation'
);

select is(
  has_function_privilege('authenticated', 'app.report_shortages(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_shortages'
);

select is(
  has_function_privilege('authenticated', 'app.report_loan_balances(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_loan_balances'
);

select * from finish();
rollback;
