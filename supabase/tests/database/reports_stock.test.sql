begin;
create extension if not exists pgtap with schema extensions;

select plan(34);

create temp table rs_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into rs_ids (label) values (did.label) on conflict do nothing;
  select i.id from rs_ids i where i.label = did.label;
$$;

do $$
begin
  perform set_config('wrs.now', '2025-06-30T04:00:00.000Z', true);

  perform app.auth_user_create(pg_temp.did('owner'), 'rs_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('rider'), 'rs_rider', 'pass-rider');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active)
  values
    (pg_temp.did('owner'), 'rs_owner', 'Olga', 'Owner', '09170004001', '2019-01-01', true),
    (pg_temp.did('rider'), 'rs_rider', 'Rico', 'Rider', '09170004002', '2019-01-01', true);

  insert into public.employee_roles (employee_id, role)
  values
    (pg_temp.did('owner'), 'owner'),
    (pg_temp.did('rider'), 'rider');

  insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit, rider_id)
  values
    (pg_temp.did('cust_cur'), 'Cara', 'Current', '09170004101', '1 RS St', true, 1000000, pg_temp.did('rider')),
    (pg_temp.did('cust_7'), 'Ben', 'Seven', '09170004102', '2 RS St', true, 1000000, pg_temp.did('rider')),
    (pg_temp.did('cust_15'), 'Dan', 'Fifteen', '09170004103', '3 RS St', true, 1000000, null),
    (pg_temp.did('cust_30'), 'Eva', 'Thirty', '09170004104', '4 RS St', true, 1000000, pg_temp.did('rider')),
    (pg_temp.did('cust_paid'), 'Fay', 'Paid', '09170004105', '5 RS St', true, 1000000, pg_temp.did('rider'));

  insert into public.consumables (id, name, unit, kind, reorder_level, interval_liters, interval_days, created_at)
  values
    (pg_temp.did('cons_ok'), 'RS Filter OK', 'pcs', 'maintenance', 5, 1000, 30, '2025-06-01T01:00:00.000Z'),
    (pg_temp.did('cons_due'), 'RS Filter Due', 'pcs', 'maintenance', 5, 1000, 30, '2025-06-01T01:01:00.000Z'),
    (pg_temp.did('cons_over'), 'RS Filter Overdue', 'pcs', 'maintenance', 5, 1000, 30, '2025-06-01T01:02:00.000Z'),
    (pg_temp.did('cons_never'), 'RS Filter Never', 'pcs', 'maintenance', 5, 1000, 30, '2025-06-01T01:03:00.000Z'),
    (pg_temp.did('cons_cap'), 'RS Seals', 'pack', 'general', 10, null, null, '2025-06-01T01:04:00.000Z');

  insert into public.meter_readings (id, liters, at, logged_by)
  values
    (pg_temp.did('mr_1'), 1500, '2025-06-20T02:00:00.000Z', pg_temp.did('owner')),
    (pg_temp.did('mr_future'), 99999, '2025-07-05T02:00:00.000Z', pg_temp.did('owner'));

  insert into public.maintenance_logs (id, consumable_id, at, meter_liters, logged_by)
  values
    (pg_temp.did('ml_ok'), pg_temp.did('cons_ok'), '2025-06-15T02:00:00.000Z', 1000, pg_temp.did('owner')),
    (pg_temp.did('ml_due'), pg_temp.did('cons_due'), '2025-06-15T02:00:00.000Z', 650, pg_temp.did('owner')),
    (pg_temp.did('ml_over'), pg_temp.did('cons_over'), '2025-06-15T02:00:00.000Z', 400, pg_temp.did('owner')),
    (pg_temp.did('ml_future'), pg_temp.did('cons_never'), '2025-07-05T02:00:00.000Z', 1500, pg_temp.did('owner'));

  insert into public.stock_entries (id, consumable_id, qty, kind, created_by, created_at)
  values
    (pg_temp.did('se_ok'), pg_temp.did('cons_ok'), 20, 'restock', pg_temp.did('owner'), '2025-06-02T01:00:00.000Z'),
    (pg_temp.did('se_cap'), pg_temp.did('cons_cap'), 8.500, 'restock', pg_temp.did('owner'), '2025-06-02T01:00:00.000Z'),
    (pg_temp.did('se_future'), pg_temp.did('cons_cap'), 50, 'restock', pg_temp.did('owner'), '2025-07-02T01:00:00.000Z');

  insert into public.water_readings (id, tds, ph, at, logged_by)
  values
    (pg_temp.did('wr_ok'), 8.00, 7.00, '2025-06-10T02:00:00.000Z', pg_temp.did('owner')),
    (pg_temp.did('wr_bad'), 95.00, 7.00, '2025-06-12T02:00:00.000Z', pg_temp.did('owner'));

  insert into public.container_counts (id, date, container_type, "full", empty, expected_full, expected_empty, created_by)
  values
    (pg_temp.did('cc_ok'), '2025-06-10', 'round', 50, 20, 50, 20, pg_temp.did('owner')),
    (pg_temp.did('cc_off'), '2025-06-11', 'slim', 48, 20, 50, 20, pg_temp.did('owner'));

  insert into public.container_movements (
    id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by, created_at
  )
  values
    (pg_temp.did('cm_buy'), 'purchased', 'round', 10, true, 'external', 'station', null, null, pg_temp.did('owner'), '2025-06-05T01:00:00.000Z'),
    (pg_temp.did('cm_load'), 'to_rider', 'round', 4, true, 'station', 'rider', pg_temp.did('rider'), null, pg_temp.did('owner'), '2025-06-05T02:00:00.000Z'),
    (pg_temp.did('cm_del'), 'to_customer', 'round', 2, true, 'rider', 'customer', pg_temp.did('rider'), pg_temp.did('cust_cur'), pg_temp.did('owner'), '2025-06-05T03:00:00.000Z'),
    (pg_temp.did('cm_future'), 'purchased', 'slim', 99, true, 'external', 'station', null, null, pg_temp.did('owner'), '2025-06-25T01:00:00.000Z');

  insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
  values
    (pg_temp.did('ds1'), pg_temp.did('owner'), '2025-05-01T00:00:00.000Z', 10000);

  insert into public.trips (id, rider_id, created_by, status, loaded_at)
  values
    (pg_temp.did('trip1'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2025-05-15T01:00:00.000Z');

  insert into public.deliveries (id, trip_id, customer_id, payment_type, amount, created_at)
  values
    (pg_temp.did('del_cur'), pg_temp.did('trip1'), pg_temp.did('cust_cur'), 'credit', 1000, '2025-06-28T02:00:00.000Z'),
    (pg_temp.did('del_7_old'), pg_temp.did('trip1'), pg_temp.did('cust_7'), 'credit', 2000, '2025-05-20T02:00:00.000Z'),
    (pg_temp.did('del_7_mid'), pg_temp.did('trip1'), pg_temp.did('cust_7'), 'credit', 3000, '2025-06-20T02:00:00.000Z'),
    (pg_temp.did('del_15'), pg_temp.did('trip1'), pg_temp.did('cust_15'), 'credit', 4000, '2025-06-10T02:00:00.000Z'),
    (pg_temp.did('del_30'), pg_temp.did('trip1'), pg_temp.did('cust_30'), 'credit', 5000, '2025-05-25T02:00:00.000Z'),
    (pg_temp.did('del_paid'), pg_temp.did('trip1'), pg_temp.did('cust_paid'), 'credit', 6000, '2025-05-25T02:00:00.000Z');

  insert into public.payments (id, customer_id, amount, collected_by, source, drawer_session_id, method, created_at)
  values
    (pg_temp.did('pay_7_fifo'), pg_temp.did('cust_7'), 2000, pg_temp.did('owner'), 'drawer', pg_temp.did('ds1'), 'cash', '2025-06-25T02:00:00.000Z'),
    (pg_temp.did('pay_all'), pg_temp.did('cust_paid'), 6000, pg_temp.did('owner'), 'drawer', pg_temp.did('ds1'), 'cash', '2025-06-25T02:00:00.000Z');
end;
$$;

select is(
  (select elem ->> 'status' from jsonb_array_elements(app.maintenance_as_of('2025-06-20T15:59:59.999Z')) as elem where elem ->> 'name' = 'RS Filter OK'),
  'ok',
  'maintenance_as_of classifies filter below 80% as ok'
);

select is(
  (select elem ->> 'status' from jsonb_array_elements(app.maintenance_as_of('2025-06-20T15:59:59.999Z')) as elem where elem ->> 'name' = 'RS Filter Due'),
  'due',
  'maintenance_as_of classifies filter at 85% as due'
);

select is(
  (select elem ->> 'status' from jsonb_array_elements(app.maintenance_as_of('2025-06-20T15:59:59.999Z')) as elem where elem ->> 'name' = 'RS Filter Overdue'),
  'overdue',
  'maintenance_as_of classifies filter over 100% as overdue'
);

select is(
  (select elem ->> 'status' from jsonb_array_elements(app.maintenance_as_of('2025-06-20T15:59:59.999Z')) as elem where elem ->> 'name' = 'RS Filter Never'),
  'overdue',
  'maintenance_as_of ignores future replacement logs and marks unreplaced item overdue'
);

select is(
  exists (select 1 from jsonb_array_elements(app.maintenance_as_of('2025-06-20T15:59:59.999Z')) as elem where elem ->> 'name' = 'RS Seals'),
  false,
  'maintenance_as_of ignores non-maintenance consumables'
);

select is(
  (select elem ->> 'status' from jsonb_array_elements(app.report_maintenance_due('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb) -> 'rows') as elem where elem ->> 'item' = 'RS Filter Due'),
  'Due soon',
  'report_maintenance_due formats status label'
);

select is(
  app.report_maintenance_due_summary('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb) ->> 'tone',
  'warn',
  'report_maintenance_due_summary warns when due or overdue items exist'
);

select is(
  jsonb_array_length(app.report_water_quality('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb) -> 'rows'),
  2,
  'report_water_quality returns readings in range'
);

select is(
  (app.report_water_quality('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb) -> 'rows' -> 0) ->> 'outOfRange',
  'Yes',
  'report_water_quality flags out-of-range reading as Yes'
);

select is(
  (app.report_water_quality('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb) -> 'rows' -> 1) ->> 'outOfRange',
  'No',
  'report_water_quality flags in-range reading as No'
);

select is(
  app.report_water_quality_summary('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb),
  jsonb_build_object('slug', 'water-quality', 'value', 95.00, 'count', 2, 'tone', 'warn'),
  'report_water_quality_summary returns latest tds and warns if out of range'
);

select is(
  app.report_water_quality_summary('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb),
  jsonb_build_object('slug', 'water-quality', 'value', 8.00, 'count', 1, 'tone', 'default'),
  'report_water_quality_summary uses default tone when latest is in range'
);

select is(
  app.report_water_quality_summary('{"from":"2025-06-01","to":"2025-06-05"}'::jsonb),
  jsonb_build_object('slug', 'water-quality', 'value', null, 'count', 0, 'tone', 'default'),
  'report_water_quality_summary returns null value when range has no readings'
);

select is(
  jsonb_array_length(app.report_container_count_variance('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb) -> 'rows'),
  2,
  'report_container_count_variance returns counts in range'
);

select is(
  (app.report_container_count_variance('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb) -> 'rows' -> 0) ->> 'varianceFull',
  '-2',
  'report_container_count_variance computes varianceFull'
);

select is(
  app.report_container_count_variance_summary('{"from":"2025-06-01","to":"2025-06-20"}'::jsonb),
  jsonb_build_object('slug', 'container-count-variance', 'value', 1, 'count', 2, 'tone', 'warn'),
  'report_container_count_variance_summary counts rows with nonzero variance'
);

select is(
  app.report_container_count_variance_summary('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb),
  jsonb_build_object('slug', 'container-count-variance', 'value', 0, 'count', 1, 'tone', 'default'),
  'report_container_count_variance_summary uses default tone when all counts match'
);

select is(
  jsonb_array_length(app.report_containers_held('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb) -> 'rows'),
  3,
  'report_containers_held excludes external and future movements'
);

select is(
  (select elem -> 'full' from jsonb_array_elements(app.report_containers_held('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb) -> 'rows') as elem where elem ->> 'location' = 'Cara Current'),
  'null'::jsonb,
  'report_containers_held nulls full for customer rows'
);

select is(
  (select elem ->> 'total' from jsonb_array_elements(app.report_containers_held('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb) -> 'rows') as elem where elem ->> 'location' = 'Station'),
  '6',
  'report_containers_held computes station holding balance as of range end'
);

select is(
  app.report_containers_held_summary('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb),
  jsonb_build_object('slug', 'containers-held', 'value', 10, 'count', 3, 'tone', 'default'),
  'report_containers_held_summary sums total containers across non-external locations'
);

select is(
  (select elem ->> 'item' from jsonb_array_elements(app.report_stock_reorder('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb) -> 'rows') as elem where elem ->> 'item' = 'RS Seals (pack)'),
  'RS Seals (pack)',
  'report_stock_reorder formats item with unit'
);

select is(
  (select elem ->> 'onHand' from jsonb_array_elements(app.report_stock_reorder('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb) -> 'rows') as elem where elem ->> 'item' = 'RS Seals (pack)'),
  '8.5',
  'report_stock_reorder trims trailing scale and ignores future stock entries'
);

select is(
  (select elem ->> 'status' from jsonb_array_elements(app.report_stock_reorder('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb) -> 'rows') as elem where elem ->> 'item' = 'RS Seals (pack)'),
  'Reorder now',
  'report_stock_reorder labels items below reorder_level as Reorder now'
);

select is(
  app.report_stock_reorder_summary('{"from":"2025-06-01","to":"2025-06-10"}'::jsonb),
  jsonb_build_object('slug', 'stock-reorder', 'value', 4, 'count', 5, 'tone', 'warn'),
  'report_stock_reorder_summary counts items needing reorder as of range end'
);

select is(
  array(
    select elem ->> 'bucket'
    from jsonb_array_elements(app.report_credit_aging('{"from":"2025-06-01","to":"2025-06-30"}'::jsonb) -> 'rows') as elem
  ),
  array['Current', '7 days', '15 days', '30+ days'],
  'report_credit_aging buckets unpaid balances via FIFO and orders by bucket rank'
);

select is(
  (app.report_credit_aging('{"from":"2025-06-01","to":"2025-06-30"}'::jsonb) -> 'rows' -> 1) ->> 'customer',
  'Ben Seven',
  'report_credit_aging FIFO payment clears oldest invoice and moves customer to 7 days bucket'
);

select is(
  app.report_credit_aging_summary('{"from":"2025-06-01","to":"2025-06-30"}'::jsonb),
  jsonb_build_object('slug', 'credit-aging', 'value', 13000, 'count', 4, 'tone', 'default'),
  'report_credit_aging_summary sums unpaid credit balances and excludes paid-off customers'
);

select is(
  has_function_privilege('authenticated', 'app.maintenance_as_of(timestamptz)', 'execute'),
  false,
  'authenticated cannot execute app.maintenance_as_of'
);

select is(
  has_function_privilege('authenticated', 'app.report_maintenance_due(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_maintenance_due'
);

select is(
  has_function_privilege('authenticated', 'app.report_water_quality(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_water_quality'
);

select is(
  has_function_privilege('authenticated', 'app.report_container_count_variance(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_container_count_variance'
);

select is(
  has_function_privilege('authenticated', 'app.report_containers_held(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_containers_held'
);

select is(
  has_function_privilege('authenticated', 'app.report_credit_aging(jsonb)', 'execute'),
  false,
  'authenticated cannot execute app.report_credit_aging'
);

select * from finish();
rollback;
