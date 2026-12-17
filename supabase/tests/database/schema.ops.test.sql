begin;
create extension if not exists pgtap with schema extensions;

select plan(641);

create temp table ops_columns (ord serial, tbl name, col name, typ text, is_not_null boolean, default_expr text);

insert into ops_columns (tbl, col, typ, is_not_null, default_expr) values
  ('deliveries', 'id', 'uuid', true, null),
  ('deliveries', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('deliveries', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('deliveries', 'trip_id', 'uuid', true, null),
  ('deliveries', 'customer_id', 'uuid', true, null),
  ('deliveries', 'amount', 'integer', true, null),
  ('deliveries', 'payment_type', 'payment_type', true, null),
  ('deliveries', 'voided_at', 'timestamp(3) with time zone', false, null),
  ('delivery_lines', 'delivery_id', 'uuid', true, null),
  ('delivery_lines', 'product_id', 'uuid', true, null),
  ('delivery_lines', 'qty', 'integer', true, null),
  ('delivery_lines', 'unit_price', 'integer', true, null),
  ('delivery_lines', 'empties_collected', 'integer', true, '0'),
  ('walk_in_sales', 'id', 'uuid', true, null),
  ('walk_in_sales', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('walk_in_sales', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('walk_in_sales', 'drawer_session_id', 'uuid', true, null),
  ('walk_in_sales', 'customer_id', 'uuid', false, null),
  ('walk_in_sales', 'amount', 'integer', true, null),
  ('walk_in_sales', 'payment_type', 'payment_type', true, null),
  ('walk_in_sales', 'voided_at', 'timestamp(3) with time zone', false, null),
  ('walk_in_sale_lines', 'sale_id', 'uuid', true, null),
  ('walk_in_sale_lines', 'product_id', 'uuid', true, null),
  ('walk_in_sale_lines', 'qty', 'integer', true, null),
  ('walk_in_sale_lines', 'unit_price', 'integer', true, null),
  ('walk_in_sale_lines', 'borrowed', 'integer', true, '0'),
  ('walk_in_sale_lines', 'returned', 'integer', true, '0'),
  ('payments', 'id', 'uuid', true, null),
  ('payments', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('payments', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('payments', 'customer_id', 'uuid', true, null),
  ('payments', 'amount', 'integer', true, null),
  ('payments', 'collected_by', 'uuid', true, null),
  ('payments', 'source', 'cash_source', true, null),
  ('payments', 'trip_id', 'uuid', false, null),
  ('payments', 'drawer_session_id', 'uuid', false, null),
  ('payments', 'method', 'payment_method', true, 'cash'),
  ('payments', 'voided_at', 'timestamp(3) with time zone', false, null),
  ('deposit_entries', 'id', 'uuid', true, null),
  ('deposit_entries', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('deposit_entries', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('deposit_entries', 'customer_id', 'uuid', true, null),
  ('deposit_entries', 'container_type', 'character varying(16)', true, null),
  ('deposit_entries', 'qty', 'integer', true, null),
  ('deposit_entries', 'amount', 'integer', true, null),
  ('deposit_entries', 'kind', 'deposit_entry_kind', true, null),
  ('deposit_entries', 'created_by', 'uuid', true, null),
  ('deposit_entries', 'method', 'payment_method', false, null),
  ('deposit_entries', 'trip_id', 'uuid', false, null),
  ('deposit_entries', 'drawer_session_id', 'uuid', false, null),
  ('deposit_entries', 'ref_type', 'character varying(32)', false, null),
  ('deposit_entries', 'ref_id', 'uuid', false, null),
  ('container_movements', 'id', 'uuid', true, null),
  ('container_movements', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('container_movements', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('container_movements', 'type', 'container_movement_type', true, null),
  ('container_movements', 'container_type', 'character varying(16)', true, null),
  ('container_movements', 'qty', 'integer', true, null),
  ('container_movements', 'full', 'boolean', true, null),
  ('container_movements', 'from_location', 'container_location', true, null),
  ('container_movements', 'to_location', 'container_location', true, null),
  ('container_movements', 'rider_id', 'uuid', false, null),
  ('container_movements', 'customer_id', 'uuid', false, null),
  ('container_movements', 'reason', 'character varying(255)', false, null),
  ('container_movements', 'ref_type', 'character varying(32)', false, null),
  ('container_movements', 'ref_id', 'uuid', false, null),
  ('container_movements', 'created_by', 'uuid', true, null),
  ('container_counts', 'id', 'uuid', true, null),
  ('container_counts', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('container_counts', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('container_counts', 'date', 'date', true, null),
  ('container_counts', 'container_type', 'character varying(16)', true, null),
  ('container_counts', 'full', 'integer', true, null),
  ('container_counts', 'empty', 'integer', true, null),
  ('container_counts', 'expected_full', 'integer', true, null),
  ('container_counts', 'expected_empty', 'integer', true, null),
  ('container_counts', 'created_by', 'uuid', true, null),
  ('shortages', 'id', 'uuid', true, null),
  ('shortages', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('shortages', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('shortages', 'employee_id', 'uuid', true, null),
  ('shortages', 'source', 'cash_source', true, null),
  ('shortages', 'ref_id', 'uuid', true, null),
  ('shortages', 'cash', 'integer', true, '0'),
  ('shortages', 'containers', 'integer', true, '0'),
  ('shortages', 'excluded_run_id', 'uuid', false, null),
  ('shortages', 'exclusion_reason', 'character varying(255)', false, null),
  ('shortages', 'deducted_run_id', 'uuid', false, null),
  ('shortages', 'dismissed_at', 'timestamp(3) with time zone', false, null),
  ('shortages', 'dismiss_reason', 'character varying(255)', false, null),
  ('shortages', 'dismissed_by', 'uuid', false, null),
  ('consumables', 'id', 'uuid', true, null),
  ('consumables', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('consumables', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('consumables', 'name', 'character varying(255)', true, null),
  ('consumables', 'unit', 'character varying(16)', true, null),
  ('consumables', 'kind', 'consumable_kind', true, null),
  ('consumables', 'reorder_level', 'numeric(10,3)', true, '0'),
  ('consumables', 'interval_liters', 'integer', false, null),
  ('consumables', 'interval_days', 'integer', false, null),
  ('product_usages', 'product_id', 'uuid', true, null),
  ('product_usages', 'consumable_id', 'uuid', true, null),
  ('product_usages', 'qty_per_unit', 'numeric(10,3)', true, null),
  ('stock_entries', 'id', 'uuid', true, null),
  ('stock_entries', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('stock_entries', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('stock_entries', 'consumable_id', 'uuid', true, null),
  ('stock_entries', 'qty', 'numeric(10,3)', true, null),
  ('stock_entries', 'reason', 'character varying(255)', false, null),
  ('stock_entries', 'ref_id', 'uuid', false, null),
  ('stock_entries', 'created_by', 'uuid', true, null),
  ('stock_entries', 'kind', 'stock_entry_kind', true, null),
  ('stock_entries', 'ref_type', 'character varying(32)', false, null),
  ('meter_readings', 'id', 'uuid', true, null),
  ('meter_readings', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('meter_readings', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('meter_readings', 'liters', 'integer', true, null),
  ('meter_readings', 'at', 'timestamp(3) with time zone', true, null),
  ('meter_readings', 'logged_by', 'uuid', true, null),
  ('maintenance_logs', 'id', 'uuid', true, null),
  ('maintenance_logs', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('maintenance_logs', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('maintenance_logs', 'consumable_id', 'uuid', true, null),
  ('maintenance_logs', 'at', 'timestamp(3) with time zone', true, null),
  ('maintenance_logs', 'meter_liters', 'integer', true, null),
  ('maintenance_logs', 'logged_by', 'uuid', true, null),
  ('water_readings', 'id', 'uuid', true, null),
  ('water_readings', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('water_readings', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('water_readings', 'tds', 'numeric(8,2)', true, null),
  ('water_readings', 'ph', 'numeric(4,2)', false, null),
  ('water_readings', 'at', 'timestamp(3) with time zone', true, null),
  ('water_readings', 'logged_by', 'uuid', true, null),
  ('lab_tests', 'id', 'uuid', true, null),
  ('lab_tests', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('lab_tests', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('lab_tests', 'type', 'character varying(255)', true, null),
  ('lab_tests', 'date', 'date', true, null),
  ('lab_tests', 'result', 'character varying(255)', true, null),
  ('lab_tests', 'next_due', 'date', true, null),
  ('lab_tests', 'created_by', 'uuid', true, null),
  ('lab_tests', 'file_id', 'uuid', true, null);

select has_table('public', t, 'public.' || t || ' exists')
from unnest(array['deliveries', 'delivery_lines', 'walk_in_sales', 'walk_in_sale_lines', 'payments', 'deposit_entries', 'container_movements', 'container_counts', 'shortages', 'consumables', 'product_usages', 'stock_entries', 'meter_readings', 'maintenance_logs', 'water_readings', 'lab_tests']::name[]) as t;

select columns_are('public', tbl, array_agg(col order by ord), 'public.' || tbl || ' has exactly the final Knex columns')
from ops_columns
group by tbl
order by min(ord);

select col_type_is('public', tbl, col, typ, tbl || '.' || col || ' is ' || typ)
from ops_columns
order by ord;

select case
  when is_not_null then col_not_null('public', tbl, col, tbl || '.' || col || ' is not null')
  else col_is_null('public', tbl, col, tbl || '.' || col || ' is nullable')
end
from ops_columns
order by ord;

select case
  when default_expr is null then col_hasnt_default('public', tbl, col, tbl || '.' || col || ' has no default')
  else col_default_is('public', tbl, col, default_expr, tbl || '.' || col || ' defaults to ' || default_expr)
end
from ops_columns
order by ord;

select col_is_pk('public', 'deliveries', array['id']::name[], 'deliveries pk (id)');
select col_is_pk('public', 'delivery_lines', array['delivery_id', 'product_id']::name[], 'delivery_lines pk (delivery_id, product_id)');
select col_is_pk('public', 'walk_in_sales', array['id']::name[], 'walk_in_sales pk (id)');
select col_is_pk('public', 'walk_in_sale_lines', array['sale_id', 'product_id']::name[], 'walk_in_sale_lines pk (sale_id, product_id)');
select col_is_pk('public', 'payments', array['id']::name[], 'payments pk (id)');
select col_is_pk('public', 'deposit_entries', array['id']::name[], 'deposit_entries pk (id)');
select col_is_pk('public', 'container_movements', array['id']::name[], 'container_movements pk (id)');
select col_is_pk('public', 'container_counts', array['id']::name[], 'container_counts pk (id)');
select col_is_pk('public', 'shortages', array['id']::name[], 'shortages pk (id)');
select col_is_pk('public', 'consumables', array['id']::name[], 'consumables pk (id)');
select col_is_pk('public', 'product_usages', array['product_id', 'consumable_id']::name[], 'product_usages pk (product_id, consumable_id)');
select col_is_pk('public', 'stock_entries', array['id']::name[], 'stock_entries pk (id)');
select col_is_pk('public', 'meter_readings', array['id']::name[], 'meter_readings pk (id)');
select col_is_pk('public', 'maintenance_logs', array['id']::name[], 'maintenance_logs pk (id)');
select col_is_pk('public', 'water_readings', array['id']::name[], 'water_readings pk (id)');
select col_is_pk('public', 'lab_tests', array['id']::name[], 'lab_tests pk (id)');

select fk_ok('public', 'deliveries', 'trip_id', 'public', 'trips', 'id', 'deliveries.trip_id references trips');
select fk_ok('public', 'deliveries', 'customer_id', 'public', 'customers', 'id', 'deliveries.customer_id references customers');
select fk_ok('public', 'delivery_lines', 'delivery_id', 'public', 'deliveries', 'id', 'delivery_lines.delivery_id references deliveries');
select fk_ok('public', 'delivery_lines', 'product_id', 'public', 'products', 'id', 'delivery_lines.product_id references products');
select fk_ok('public', 'walk_in_sales', 'drawer_session_id', 'public', 'drawer_sessions', 'id', 'walk_in_sales.drawer_session_id references drawer_sessions');
select fk_ok('public', 'walk_in_sales', 'customer_id', 'public', 'customers', 'id', 'walk_in_sales.customer_id references customers');
select fk_ok('public', 'walk_in_sale_lines', 'sale_id', 'public', 'walk_in_sales', 'id', 'walk_in_sale_lines.sale_id references walk_in_sales');
select fk_ok('public', 'walk_in_sale_lines', 'product_id', 'public', 'products', 'id', 'walk_in_sale_lines.product_id references products');
select fk_ok('public', 'payments', 'customer_id', 'public', 'customers', 'id', 'payments.customer_id references customers');
select fk_ok('public', 'payments', 'collected_by', 'public', 'employees', 'id', 'payments.collected_by references employees');
select fk_ok('public', 'payments', 'trip_id', 'public', 'trips', 'id', 'payments.trip_id references trips');
select fk_ok('public', 'payments', 'drawer_session_id', 'public', 'drawer_sessions', 'id', 'payments.drawer_session_id references drawer_sessions');
select fk_ok('public', 'deposit_entries', 'customer_id', 'public', 'customers', 'id', 'deposit_entries.customer_id references customers');
select fk_ok('public', 'deposit_entries', 'container_type', 'public', 'container_types', 'code', 'deposit_entries.container_type references container_types');
select fk_ok('public', 'deposit_entries', 'created_by', 'public', 'employees', 'id', 'deposit_entries.created_by references employees');
select fk_ok('public', 'deposit_entries', 'trip_id', 'public', 'trips', 'id', 'deposit_entries.trip_id references trips');
select fk_ok('public', 'deposit_entries', 'drawer_session_id', 'public', 'drawer_sessions', 'id', 'deposit_entries.drawer_session_id references drawer_sessions');
select fk_ok('public', 'container_movements', 'container_type', 'public', 'container_types', 'code', 'container_movements.container_type references container_types');
select fk_ok('public', 'container_movements', 'rider_id', 'public', 'employees', 'id', 'container_movements.rider_id references employees');
select fk_ok('public', 'container_movements', 'customer_id', 'public', 'customers', 'id', 'container_movements.customer_id references customers');
select fk_ok('public', 'container_movements', 'created_by', 'public', 'employees', 'id', 'container_movements.created_by references employees');
select fk_ok('public', 'container_counts', 'container_type', 'public', 'container_types', 'code', 'container_counts.container_type references container_types');
select fk_ok('public', 'container_counts', 'created_by', 'public', 'employees', 'id', 'container_counts.created_by references employees');
select fk_ok('public', 'shortages', 'employee_id', 'public', 'employees', 'id', 'shortages.employee_id references employees');
select fk_ok('public', 'shortages', 'dismissed_by', 'public', 'employees', 'id', 'shortages.dismissed_by references employees');
select fk_ok('public', 'product_usages', 'product_id', 'public', 'products', 'id', 'product_usages.product_id references products');
select fk_ok('public', 'product_usages', 'consumable_id', 'public', 'consumables', 'id', 'product_usages.consumable_id references consumables');
select fk_ok('public', 'stock_entries', 'consumable_id', 'public', 'consumables', 'id', 'stock_entries.consumable_id references consumables');
select fk_ok('public', 'stock_entries', 'created_by', 'public', 'employees', 'id', 'stock_entries.created_by references employees');
select fk_ok('public', 'meter_readings', 'logged_by', 'public', 'employees', 'id', 'meter_readings.logged_by references employees');
select fk_ok('public', 'maintenance_logs', 'consumable_id', 'public', 'consumables', 'id', 'maintenance_logs.consumable_id references consumables');
select fk_ok('public', 'maintenance_logs', 'logged_by', 'public', 'employees', 'id', 'maintenance_logs.logged_by references employees');
select fk_ok('public', 'water_readings', 'logged_by', 'public', 'employees', 'id', 'water_readings.logged_by references employees');
select fk_ok('public', 'lab_tests', 'created_by', 'public', 'employees', 'id', 'lab_tests.created_by references employees');
select fk_ok('public', 'shortages', 'excluded_run_id', 'public', 'pay_runs', 'id', 'shortages.excluded_run_id references pay_runs');
select fk_ok('public', 'shortages', 'deducted_run_id', 'public', 'pay_runs', 'id', 'shortages.deducted_run_id references pay_runs');
select fk_ok('public', 'lab_tests', 'file_id', 'public', 'files', 'id', 'lab_tests.file_id references files');

select is(
  (select confdeltype::text from pg_constraint where conrelid = 'public.delivery_lines'::regclass and confrelid = 'public.deliveries'::regclass),
  'c',
  'delivery_lines.delivery_id -> deliveries is on delete cascade (Knex onDelete CASCADE)'
);

select is(
  (select count(*) from pg_constraint where contype = 'f' and conrelid = any (array['public.deliveries', 'public.delivery_lines', 'public.walk_in_sales', 'public.walk_in_sale_lines', 'public.payments', 'public.deposit_entries', 'public.container_movements', 'public.container_counts', 'public.shortages', 'public.consumables', 'public.product_usages', 'public.stock_entries', 'public.meter_readings', 'public.maintenance_logs', 'public.water_readings', 'public.lab_tests']::regclass[]) and confdeltype <> 'a' and conrelid <> 'public.delivery_lines'::regclass),
  0::bigint,
  'no ops table other than delivery_lines declares a delete rule (Knex default no action)'
);

select is(
  (select count(*) from pg_constraint where contype = 'f' and conrelid = any (array['public.employees', 'public.pay_plans', 'public.customers', 'public.customer_ownerships', 'public.container_types', 'public.products', 'public.prices', 'public.drawer_sessions', 'public.trips', 'public.trip_lines']::regclass[]) and confrelid = any (array['public.deliveries', 'public.delivery_lines', 'public.walk_in_sales', 'public.walk_in_sale_lines', 'public.payments', 'public.deposit_entries', 'public.container_movements', 'public.container_counts', 'public.shortages', 'public.consumables', 'public.product_usages', 'public.stock_entries', 'public.meter_readings', 'public.maintenance_logs', 'public.water_readings', 'public.lab_tests']::regclass[])),
  0::bigint,
  'no Knex FK points from a core table to an ops table, so there is no deferred FK to add'
);

select is(
  (select count(*) from (select conrelid, confrelid, conkey from pg_constraint where contype = 'f' and conrelid = any (array['public.deliveries', 'public.delivery_lines', 'public.walk_in_sales', 'public.walk_in_sale_lines', 'public.payments', 'public.deposit_entries', 'public.container_movements', 'public.container_counts', 'public.shortages', 'public.consumables', 'public.product_usages', 'public.stock_entries', 'public.meter_readings', 'public.maintenance_logs', 'public.water_readings', 'public.lab_tests']::regclass[]) group by conrelid, confrelid, conkey having count(*) > 1) d),
  0::bigint,
  'every ops FK exists exactly once'
);

select is(
  (select count(*) from pg_constraint where contype = 'f' and conrelid = any (array['public.deliveries', 'public.delivery_lines', 'public.walk_in_sales', 'public.walk_in_sale_lines', 'public.payments', 'public.deposit_entries', 'public.container_movements', 'public.container_counts', 'public.shortages', 'public.consumables', 'public.product_usages', 'public.stock_entries', 'public.meter_readings', 'public.maintenance_logs', 'public.water_readings', 'public.lab_tests']::regclass[])),
  37::bigint,
  'the 16 ops tables carry exactly the 37 FKs listed above (34 here plus the 3 that schema_expense_payroll adds: shortages.excluded_run_id, shortages.deducted_run_id, lab_tests.file_id)'
);

select has_index('public', 'delivery_lines', 'delivery_lines_product_id_index', array['product_id']::name[], 'delivery_lines index delivery_lines_product_id_index');
select has_index('public', 'walk_in_sales', 'walk_in_sales_drawer_session_id_index', array['drawer_session_id']::name[], 'walk_in_sales index walk_in_sales_drawer_session_id_index');
select has_index('public', 'walk_in_sales', 'walk_in_sales_customer_id_index', array['customer_id']::name[], 'walk_in_sales index walk_in_sales_customer_id_index');
select has_index('public', 'walk_in_sale_lines', 'walk_in_sale_lines_product_id_index', array['product_id']::name[], 'walk_in_sale_lines index walk_in_sale_lines_product_id_index');
select has_index('public', 'payments', 'payments_customer_id_index', array['customer_id']::name[], 'payments index payments_customer_id_index');
select has_index('public', 'payments', 'payments_collected_by_index', array['collected_by']::name[], 'payments index payments_collected_by_index');
select has_index('public', 'payments', 'payments_trip_id_index', array['trip_id']::name[], 'payments index payments_trip_id_index');
select has_index('public', 'payments', 'payments_drawer_session_id_index', array['drawer_session_id']::name[], 'payments index payments_drawer_session_id_index');
select has_index('public', 'deposit_entries', 'deposit_entries_customer_id_index', array['customer_id']::name[], 'deposit_entries index deposit_entries_customer_id_index');
select has_index('public', 'deposit_entries', 'deposit_entries_container_type_index', array['container_type']::name[], 'deposit_entries index deposit_entries_container_type_index');
select has_index('public', 'deposit_entries', 'deposit_entries_created_by_index', array['created_by']::name[], 'deposit_entries index deposit_entries_created_by_index');
select has_index('public', 'deposit_entries', 'deposit_entries_trip_id_index', array['trip_id']::name[], 'deposit_entries index deposit_entries_trip_id_index');
select has_index('public', 'deposit_entries', 'deposit_entries_drawer_session_id_index', array['drawer_session_id']::name[], 'deposit_entries index deposit_entries_drawer_session_id_index');
select has_index('public', 'container_movements', 'container_movements_container_type_index', array['container_type']::name[], 'container_movements index container_movements_container_type_index');
select has_index('public', 'container_movements', 'container_movements_rider_id_index', array['rider_id']::name[], 'container_movements index container_movements_rider_id_index');
select has_index('public', 'container_movements', 'container_movements_customer_id_index', array['customer_id']::name[], 'container_movements index container_movements_customer_id_index');
select has_index('public', 'container_movements', 'container_movements_created_by_index', array['created_by']::name[], 'container_movements index container_movements_created_by_index');
select has_index('public', 'container_counts', 'container_counts_container_type_index', array['container_type']::name[], 'container_counts index container_counts_container_type_index');
select has_index('public', 'container_counts', 'container_counts_created_by_index', array['created_by']::name[], 'container_counts index container_counts_created_by_index');
select has_index('public', 'shortages', 'shortages_employee_id_index', array['employee_id']::name[], 'shortages index shortages_employee_id_index');
select has_index('public', 'shortages', 'shortages_dismissed_by_index', array['dismissed_by']::name[], 'shortages index shortages_dismissed_by_index');
select has_index('public', 'product_usages', 'product_usages_consumable_id_index', array['consumable_id']::name[], 'product_usages index product_usages_consumable_id_index');
select has_index('public', 'stock_entries', 'stock_entries_consumable_id_index', array['consumable_id']::name[], 'stock_entries index stock_entries_consumable_id_index');
select has_index('public', 'stock_entries', 'stock_entries_created_by_index', array['created_by']::name[], 'stock_entries index stock_entries_created_by_index');
select has_index('public', 'meter_readings', 'meter_readings_logged_by_index', array['logged_by']::name[], 'meter_readings index meter_readings_logged_by_index');
select has_index('public', 'maintenance_logs', 'maintenance_logs_consumable_id_index', array['consumable_id']::name[], 'maintenance_logs index maintenance_logs_consumable_id_index');
select has_index('public', 'maintenance_logs', 'maintenance_logs_logged_by_index', array['logged_by']::name[], 'maintenance_logs index maintenance_logs_logged_by_index');
select has_index('public', 'water_readings', 'water_readings_logged_by_index', array['logged_by']::name[], 'water_readings index water_readings_logged_by_index');
select has_index('public', 'lab_tests', 'lab_tests_created_by_index', array['created_by']::name[], 'lab_tests index lab_tests_created_by_index');
select has_index('public', 'deliveries', 'deliveries_customer_id_created_at_index', array['customer_id', 'created_at']::name[], 'deliveries index deliveries_customer_id_created_at_index');
select has_index('public', 'deliveries', 'deliveries_trip_id_customer_id_index', array['trip_id', 'customer_id']::name[], 'deliveries index deliveries_trip_id_customer_id_index');
select has_index('public', 'shortages', 'shortages_excluded_run_id_index', array['excluded_run_id']::name[], 'shortages index shortages_excluded_run_id_index');
select has_index('public', 'shortages', 'shortages_deducted_run_id_index', array['deducted_run_id']::name[], 'shortages index shortages_deducted_run_id_index');
select has_index('public', 'lab_tests', 'lab_tests_file_id_index', array['file_id']::name[], 'lab_tests index lab_tests_file_id_index');
select has_index('public', 'deposit_entries', 'deposit_entries_ref_type_ref_id_index', array['ref_type', 'ref_id']::name[], 'deposit_entries index deposit_entries_ref_type_ref_id_index');
select has_index('public', 'container_movements', 'container_movements_ref_type_ref_id_index', array['ref_type', 'ref_id']::name[], 'container_movements index container_movements_ref_type_ref_id_index');
select has_index('public', 'delivery_lines', 'delivery_lines_pkey', array['delivery_id', 'product_id']::name[], 'delivery_lines.delivery_id fk is covered by the pk');
select has_index('public', 'walk_in_sale_lines', 'walk_in_sale_lines_pkey', array['sale_id', 'product_id']::name[], 'walk_in_sale_lines.sale_id fk is covered by the pk');
select has_index('public', 'product_usages', 'product_usages_pkey', array['product_id', 'consumable_id']::name[], 'product_usages.product_id fk is covered by the pk');

select has_index('public', t, t || '_updated_at_index', array['updated_at']::name[], t || '.updated_at sync cursor index (record helper)')
from unnest(array['deliveries', 'walk_in_sales', 'payments', 'deposit_entries', 'container_movements', 'container_counts', 'shortages', 'consumables', 'stock_entries', 'meter_readings', 'maintenance_logs', 'water_readings', 'lab_tests']::name[]) as t;

select index_is_unique('public', 'container_counts', 'container_counts_date_container_type_unique', 'container_counts (date, container_type) is unique');
select col_is_unique('public', 'container_counts', array['date', 'container_type']::name[], 'container_counts unique on (date, container_type)');

select has_trigger('public', t, 'touch_updated_at', t || ' has the touch_updated_at trigger')
from unnest(array['deliveries', 'walk_in_sales', 'payments', 'deposit_entries', 'container_movements', 'container_counts', 'shortages', 'consumables', 'stock_entries', 'meter_readings', 'maintenance_logs', 'water_readings', 'lab_tests']::name[]) as t;

select trigger_is('public', t, 'touch_updated_at', 'app', 'touch_updated_at', t || '.touch_updated_at calls app.touch_updated_at()')
from unnest(array['deliveries', 'walk_in_sales', 'payments', 'deposit_entries', 'container_movements', 'container_counts', 'shortages', 'consumables', 'stock_entries', 'meter_readings', 'maintenance_logs', 'water_readings', 'lab_tests']::name[]) as t;

select hasnt_trigger('public', t, 'touch_updated_at', t || ' has no touch_updated_at trigger (no record columns)')
from unnest(array['delivery_lines', 'walk_in_sale_lines', 'product_usages']::name[]) as t;

select is(
  (select count(*) from pg_constraint where contype = 'c' and conrelid = any (array['public.meter_readings', 'public.maintenance_logs']::regclass[])),
  2::bigint,
  'meter_readings.liters and maintenance_logs.meter_liters carry the unsigned check'
);

select ok(not has_table_privilege('anon', 'public.' || t, 'select,insert,update,delete,references,trigger'), t || ' grants nothing to anon')
from unnest(array['deliveries', 'delivery_lines', 'walk_in_sales', 'walk_in_sale_lines', 'payments', 'deposit_entries', 'container_movements', 'container_counts', 'shortages', 'consumables', 'product_usages', 'stock_entries', 'meter_readings', 'maintenance_logs', 'water_readings', 'lab_tests']::name[]) as t;

create temp table ops_ids as
select
  gen_random_uuid() as owner_id,
  gen_random_uuid() as customer_id,
  gen_random_uuid() as product_id,
  gen_random_uuid() as trip_id,
  gen_random_uuid() as drawer_id,
  gen_random_uuid() as delivery_id,
  gen_random_uuid() as sale_id,
  gen_random_uuid() as consumable_id,
  gen_random_uuid() as ghost_id;

insert into auth.users (id) select owner_id from ops_ids;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id)
select owner_id, 'ops_owner_' || replace(owner_id::text, '-', ''), '2026-01-05', 'Ana', 'Reyes', pg_temp.builtin_role_id('owner') from ops_ids;

insert into public.customers (id, first_name, last_name, phone, address)
select customer_id, 'Liza', 'Cruz', 'ops-' || left(replace(customer_id::text, '-', ''), 20), 'Purok 1' from ops_ids;

insert into public.container_types (code, deliverable, deposit_amount) values ('OPS_T', true, 10000);

insert into public.products (id, name, kind)
select product_id, 'Ops refill', 'refill' from ops_ids;

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
select drawer_id, owner_id, '2026-12-09T16:00:00Z', 50000 from ops_ids;

insert into public.trips (id, rider_id, created_by, loaded_at)
select trip_id, owner_id, owner_id, '2026-12-09T16:00:00Z' from ops_ids;

insert into public.consumables (id, name, unit, kind)
select consumable_id, 'Ops filter', 'pc', 'per_unit' from ops_ids;

select set_config('wrs.now', '2026-12-09T16:00:00.000Z', true);

insert into public.deliveries (id, updated_at, trip_id, customer_id, amount, payment_type, voided_at)
select delivery_id, '2000-01-01T00:00:00Z', trip_id, customer_id, 7000, 'cash', '2026-12-09T16:00:00.1239Z' from ops_ids;

select is(
  (select created_at from public.deliveries d join ops_ids i on d.id = i.delivery_id),
  '2026-12-09 16:00:00+00'::timestamptz,
  'created_at defaults to app.now(): wrs.now 2026-12-09T16:00:00.000Z is the business time'
);

select is(
  (select voided_at from public.deliveries d join ops_ids i on d.id = i.delivery_id),
  '2026-12-09 16:00:00.124+00'::timestamptz,
  'timestamptz(3) keeps milliseconds: .1239 rounds to .124'
);

update public.deliveries set amount = 7000 where id = (select delivery_id from ops_ids);

select is(
  (select updated_at from public.deliveries d join ops_ids i on d.id = i.delivery_id),
  '2000-01-01 00:00:00+00'::timestamptz,
  'a no-op update (amount 7000 -> 7000) leaves updated_at alone'
);

update public.deliveries set amount = 7500 where id = (select delivery_id from ops_ids);

select ok(
  (select updated_at > '2000-01-01T00:00:00Z' from public.deliveries d join ops_ids i on d.id = i.delivery_id),
  'a real update (amount 7000 -> 7500) moves updated_at to now()'
);

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
select delivery_id, product_id, 3, 2500 from ops_ids;

select is(
  (select empties_collected from public.delivery_lines l join ops_ids i on l.delivery_id = i.delivery_id),
  0,
  'delivery_lines.empties_collected defaults to 0'
);

select throws_ok(
  format('insert into public.delivery_lines (delivery_id, product_id, qty, unit_price) values (%L, %L, 1, 2500)', (select delivery_id from ops_ids), (select product_id from ops_ids)),
  '23505',
  null,
  'delivery_lines pk (delivery_id, product_id) rejects the same product twice on one delivery'
);

select throws_ok(
  format('insert into public.deliveries (id, trip_id, customer_id, amount, payment_type) values (gen_random_uuid(), %L, %L, 100, ''cash'')', (select ghost_id from ops_ids), (select customer_id from ops_ids)),
  '23503',
  null,
  'deliveries.trip_id rejects a trip that does not exist'
);

select throws_ok(
  format('insert into public.deliveries (id, trip_id, customer_id, amount, payment_type) values (gen_random_uuid(), %L, %L, 100, ''bitcoin'')', (select trip_id from ops_ids), (select customer_id from ops_ids)),
  '22P02',
  null,
  'deliveries.payment_type rejects a value outside PAYMENT_TYPES'
);

select throws_ok(
  format('insert into public.deliveries (id, trip_id, customer_id, amount, payment_type) values (gen_random_uuid(), %L, %L, 2147483648, ''cash'')', (select trip_id from ops_ids), (select customer_id from ops_ids)),
  '22003',
  null,
  'money past MONEY_MAX 2147483647 overflows the integer column'
);

select throws_ok(
  format('insert into public.deliveries (id, trip_id, customer_id, amount, payment_type) values (gen_random_uuid(), %L, %L, -2147483649, ''cash'')', (select trip_id from ops_ids), (select customer_id from ops_ids)),
  '22003',
  null,
  'money below MONEY_MIN -2147483648 overflows the integer column'
);

delete from public.deliveries where id = (select delivery_id from ops_ids);

select is(
  (select count(*) from public.delivery_lines where delivery_id = (select delivery_id from ops_ids)),
  0::bigint,
  'deleting a delivery cascades to its delivery_lines'
);

insert into public.walk_in_sales (id, drawer_session_id, amount, payment_type)
select sale_id, drawer_id, 5000, 'e_wallet' from ops_ids;

select ok(
  (select s.customer_id is null from public.walk_in_sales s join ops_ids i on s.id = i.sale_id),
  'walk_in_sales.customer_id is optional (anonymous walk-in)'
);

insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price)
select sale_id, product_id, 2, 2500 from ops_ids;

select is(
  (select borrowed + returned from public.walk_in_sale_lines l join ops_ids i on l.sale_id = i.sale_id),
  0,
  'walk_in_sale_lines.borrowed and returned default to 0'
);

insert into public.payments (id, customer_id, amount, collected_by, source)
select gen_random_uuid(), customer_id, 1000, owner_id, 'drawer' from ops_ids;

select is(
  (select method::text from public.payments p join ops_ids i on p.customer_id = i.customer_id),
  'cash',
  'payments.method defaults to cash'
);

select throws_ok(
  format('insert into public.payments (id, customer_id, amount, collected_by, source) values (gen_random_uuid(), %L, 1000, %L, ''bank'')', (select customer_id from ops_ids), (select owner_id from ops_ids)),
  '22P02',
  null,
  'payments.source rejects a value outside cash_source (trip, drawer)'
);

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, created_by)
select gen_random_uuid(), 'filled', 'OPS_T', 5, true, 'station', 'station', owner_id from ops_ids;

select is(
  (select count(*) from public.container_movements where container_type = 'OPS_T' and type = 'filled'),
  1::bigint,
  'container_movements accepts type filled (container_filled migration)'
);

insert into public.container_counts (id, date, container_type, "full", empty, expected_full, expected_empty, created_by)
select gen_random_uuid(), '2026-12-10', 'OPS_T', 10, 4, 10, 5, owner_id from ops_ids;

select throws_ok(
  format('insert into public.container_counts (id, date, container_type, "full", empty, expected_full, expected_empty, created_by) values (gen_random_uuid(), ''2026-12-10'', ''OPS_T'', 1, 1, 1, 1, %L)', (select owner_id from ops_ids)),
  '23505',
  'duplicate key value violates unique constraint "container_counts_date_container_type_unique"',
  'container_counts rejects a second count for the same date and container type'
);

insert into public.shortages (id, employee_id, source, ref_id)
select gen_random_uuid(), owner_id, 'trip', trip_id from ops_ids;

select is(
  (select cash + containers from public.shortages s join ops_ids i on s.employee_id = i.owner_id),
  0,
  'shortages.cash and containers default to 0'
);

insert into public.stock_entries (id, consumable_id, qty, created_by, kind)
select gen_random_uuid(), consumable_id, 1.2345, owner_id, 'restock' from ops_ids;

select is(
  (select qty from public.stock_entries s join ops_ids i on s.consumable_id = i.consumable_id),
  1.235::numeric,
  'stock_entries.qty is numeric(10,3): 1.2345 rounds half away from zero to 1.235'
);

select is(
  (select reorder_level from public.consumables c join ops_ids i on c.id = i.consumable_id),
  0::numeric,
  'consumables.reorder_level defaults to 0'
);

select throws_ok(
  format('insert into public.meter_readings (id, liters, at, logged_by) values (gen_random_uuid(), -1, now(), %L)', (select owner_id from ops_ids)),
  '23514',
  null,
  'meter_readings.liters mirrors Knex unsigned: -1 is rejected'
);

select throws_ok(
  format('insert into public.maintenance_logs (id, consumable_id, at, meter_liters, logged_by) values (gen_random_uuid(), %L, now(), -1, %L)', (select consumable_id from ops_ids), (select owner_id from ops_ids)),
  '23514',
  null,
  'maintenance_logs.meter_liters mirrors Knex unsigned: -1 is rejected'
);

select throws_ok(
  format('insert into public.water_readings (id, tds, at, logged_by) values (gen_random_uuid(), 1000000, now(), %L)', (select owner_id from ops_ids)),
  '22003',
  null,
  'water_readings.tds is numeric(8,2): 1000000 has 7 integer digits and overflows'
);

select throws_ok(
  format('insert into public.water_readings (id, tds, ph, at, logged_by) values (gen_random_uuid(), 150, 100, now(), %L)', (select owner_id from ops_ids)),
  '22003',
  null,
  'water_readings.ph is numeric(4,2): 100 has 3 integer digits and overflows'
);

with f as (
  insert into public.files (id, original_name, mime, size, uploaded_by)
  select gen_random_uuid(), 'lab.pdf', 'application/pdf', 1024, owner_id from ops_ids
  returning id
)
insert into public.lab_tests (id, type, date, result, next_due, created_by, file_id)
select gen_random_uuid(), 'Bacteriological', '2026-12-01', 'Pass', '2027-06-01', owner_id, f.id from ops_ids, f;

select is(
  (select count(*) from public.lab_tests where type = 'Bacteriological' and next_due = '2027-06-01'),
  1::bigint,
  'lab_tests accepts a row whose file_id references an existing file'
);

select * from finish();
rollback;
