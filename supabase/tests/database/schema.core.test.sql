begin;
create extension if not exists pgtap with schema extensions;

select plan(525);

create temp table core_columns (ord serial, tbl name, col name, typ text, is_not_null boolean, default_expr text);

insert into core_columns (tbl, col, typ, is_not_null, default_expr) values
  ('settings', 'key', 'character varying(64)', true, null),
  ('settings', 'value', 'jsonb', true, null),
  ('settings', 'effective_from', 'timestamp(3) with time zone', true, null),
  ('employees', 'id', 'uuid', true, null),
  ('employees', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('employees', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('employees', 'username', 'character varying(64)', true, null),
  ('employees', 'phone', 'character varying(32)', false, null),
  ('employees', 'active', 'boolean', true, 'true'),
  ('employees', 'hire_date', 'date', true, null),
  ('employees', 'first_name', 'character varying(255)', true, null),
  ('employees', 'last_name', 'character varying(255)', true, null),
  ('employee_roles', 'employee_id', 'uuid', true, null),
  ('employee_roles', 'role', 'role', true, null),
  ('pay_plans', 'id', 'uuid', true, null),
  ('pay_plans', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('pay_plans', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('pay_plans', 'employee_id', 'uuid', true, null),
  ('pay_plans', 'frequency', 'pay_frequency', true, null),
  ('pay_plans', 'rate_basis', 'pay_plan_rate_basis', true, null),
  ('pay_plans', 'base_rate', 'integer', true, null),
  ('pay_plans', 'quota', 'integer', false, null),
  ('pay_plans', 'incentive_per_container', 'integer', false, null),
  ('pay_plans', 'deduction_cap_pct', 'numeric(5,2)', false, null),
  ('pay_plans', 'effective_from', 'date', true, null),
  ('pay_plans', 'effective_to', 'date', false, null),
  ('pay_plans', 'rest_weekday', 'smallint', false, null),
  ('pay_plans', 'pto_days_override', 'smallint', false, null),
  ('pay_plans', 'max_loan_amount_override', 'integer', false, null),
  ('customers', 'id', 'uuid', true, null),
  ('customers', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('customers', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('customers', 'first_name', 'character varying(255)', true, null),
  ('customers', 'last_name', 'character varying(255)', true, null),
  ('customers', 'phone', 'character varying(32)', true, null),
  ('customers', 'address', 'text', true, null),
  ('customers', 'rider_id', 'uuid', false, null),
  ('customers', 'status', 'customer_status', true, 'active'),
  ('customers', 'delivery_interval_days', 'integer', false, null),
  ('customers', 'credit_enabled', 'boolean', true, 'false'),
  ('customers', 'credit_limit', 'integer', false, null),
  ('customers', 'deposit_waived', 'boolean', true, 'false'),
  ('customers', 'customer_type', 'price_audience', true, 'retail'),
  ('customer_ownerships', 'id', 'uuid', true, null),
  ('customer_ownerships', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('customer_ownerships', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('customer_ownerships', 'customer_id', 'uuid', true, null),
  ('customer_ownerships', 'rider_id', 'uuid', false, null),
  ('customer_ownerships', 'event', 'customer_ownership_event', true, null),
  ('customer_ownerships', 'by_employee_id', 'uuid', true, null),
  ('container_types', 'code', 'character varying(16)', true, null),
  ('container_types', 'deliverable', 'boolean', true, null),
  ('container_types', 'deposit_amount', 'integer', true, null),
  ('products', 'id', 'uuid', true, null),
  ('products', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('products', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('products', 'name', 'character varying(255)', true, null),
  ('products', 'kind', 'product_kind', true, null),
  ('products', 'container_type', 'character varying(16)', false, null),
  ('products', 'active', 'boolean', true, 'true'),
  ('products', 'parent_id', 'uuid', false, null),
  ('products', 'variation_label', 'character varying(255)', false, null),
  ('prices', 'product_id', 'uuid', true, null),
  ('prices', 'amount', 'integer', true, null),
  ('prices', 'effective_from', 'timestamp(3) with time zone', true, null),
  ('drawer_sessions', 'id', 'uuid', true, null),
  ('drawer_sessions', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('drawer_sessions', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('drawer_sessions', 'cashier_id', 'uuid', true, null),
  ('drawer_sessions', 'opened_at', 'timestamp(3) with time zone', true, null),
  ('drawer_sessions', 'opening_cash', 'integer', true, null),
  ('drawer_sessions', 'closed_at', 'timestamp(3) with time zone', false, null),
  ('drawer_sessions', 'counted_cash', 'integer', false, null),
  ('drawer_sessions', 'expected_cash', 'integer', false, null),
  ('drawer_sessions', 'variance', 'integer', false, null),
  ('trips', 'id', 'uuid', true, null),
  ('trips', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('trips', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('trips', 'rider_id', 'uuid', true, null),
  ('trips', 'created_by', 'uuid', true, null),
  ('trips', 'status', 'trip_status', true, 'open'),
  ('trips', 'loaded_at', 'timestamp(3) with time zone', true, null),
  ('trips', 'returned_at', 'timestamp(3) with time zone', false, null),
  ('trips', 'cash_remitted', 'integer', false, null),
  ('trips', 'reconciled_by', 'uuid', false, null),
  ('trips', 'reconciled_at', 'timestamp(3) with time zone', false, null),
  ('trips', 'ended_at', 'timestamp(3) with time zone', false, null),
  ('trips', 'received_by', 'uuid', false, null),
  ('trips', 'received_drawer_session_id', 'uuid', false, null),
  ('trip_lines', 'trip_id', 'uuid', true, null),
  ('trip_lines', 'product_id', 'uuid', true, null),
  ('trip_lines', 'loaded', 'integer', true, null),
  ('trip_lines', 'returned_full', 'integer', false, null),
  ('trip_lines', 'returned_empty', 'integer', false, null);

select has_schema('app', 'schema app exists');
select has_schema('api', 'schema api exists');

select enum_has_labels('public', 'role', array['owner', 'cashier', 'rider', 'washer', 'helper'], 'role keeps ROLES order: owner first, so roles[0] fallback is owner');
select enum_has_labels('public', 'payment_type', array['cash', 'e_wallet', 'credit'], 'payment_type = PAYMENT_TYPES');
select enum_has_labels('public', 'pay_frequency', array['daily', 'weekly', 'semi_monthly', 'monthly'], 'pay_frequency = PAY_FREQUENCIES');
select enum_has_labels('public', 'container_location', array['station', 'rider', 'customer', 'external'], 'container_location = LOCATIONS');
select enum_has_labels('public', 'customer_ownership_event', array['created', 'claimed_by_delivery', 'released', 'released_early', 'reassigned', 'assigned'], 'customer_ownership_event = api_wiring OWNERSHIP_EVENTS with assigned last');
select enum_has_labels('public', 'pay_plan_rate_basis', array['per_day', 'per_period'], 'pay_plan_rate_basis');
select enum_has_labels('public', 'customer_status', array['pending', 'active'], 'customer_status');
select enum_has_labels('public', 'product_kind', array['refill', 'container', 'bottled', 'other'], 'product_kind');
select enum_has_labels('public', 'trip_status', array['open', 'returning', 'returned', 'reconciled'], 'trip_status = api_wiring TRIP_STATUSES');
select enum_has_labels('public', 'cash_source', array['trip', 'drawer', 'owner'], 'cash_source shared by payments.source and shortages.source, with owner appended by receivables');
select enum_has_labels('public', 'deposit_entry_kind', array['collected', 'refunded', 'forfeited', 'waived'], 'deposit_entry_kind');
select enum_has_labels('public', 'container_movement_type', array['purchased', 'to_rider', 'to_customer', 'collected', 'returned', 'damaged', 'lost', 'retired', 'filled'], 'container_movement_type with filled appended by container_filled');
select enum_has_labels('public', 'consumable_kind', array['per_unit', 'maintenance', 'general'], 'consumable_kind');
select enum_has_labels('public', 'expense_source', array['drawer', 'owner'], 'expense_source');
select enum_has_labels('public', 'pay_run_status', array['draft', 'finalized'], 'pay_run_status');
select enum_has_labels('public', 'loan_type', array['advance', 'loan'], 'loan_type');
select enum_has_labels('public', 'loan_method', array['flat', 'diminishing'], 'loan_method');
select enum_has_labels('public', 'loan_status', array['requested', 'approved', 'rejected', 'released', 'paid'], 'loan_status');
select enum_has_labels('public', 'approval_status', array['pending', 'approved', 'rejected'], 'approval_status shared by voids.status and approval_requests.status');
select enum_has_labels('public', 'approval_request_kind', array['waiver'], 'approval_request_kind');
select enum_has_labels('public', 'client_op_status', array['applied', 'conflict'], 'client_op_status');
select enum_has_labels('public', 'sync_conflict_status', array['pending', 'accepted', 'voided'], 'sync_conflict_status');
select enum_has_labels('public', 'payment_method', array['cash', 'e_wallet'], 'payment_method = PAYMENT_METHODS');
select enum_has_labels('public', 'stock_entry_kind', array['restock', 'stock_take', 'usage', 'maintenance', 'void', 'expense_reversal'], 'stock_entry_kind = STOCK_KINDS');

select has_function('app', 'now', array[]::text[], 'app.now() exists');
select function_returns('app', 'now', array[]::text[], 'timestamp with time zone', 'app.now() returns timestamptz');
select volatility_is('app', 'now', array[]::text[], 'stable', 'app.now() is stable');
select has_function('app', 'touch_updated_at', array[]::text[], 'app.touch_updated_at() exists');
select function_returns('app', 'touch_updated_at', array[]::text[], 'trigger', 'app.touch_updated_at() returns trigger');

select set_config('wrs.now', '2026-12-09T15:59:59.999Z', true);
select is(app.now(), '2026-12-09 15:59:59.999+00'::timestamptz, 'wrs.now 2026-12-09T15:59:59.999Z is the business time app.now() returns');
select set_config('wrs.now', '', true);
select is(app.now(), now(), 'wrs.now empty string falls back to now()');

select ok(not has_function_privilege('anon', 'app.now()', 'execute'), 'anon cannot execute app.now()');
select ok(not has_function_privilege('anon', 'app.touch_updated_at()', 'execute'), 'anon cannot execute app.touch_updated_at()');

create table public.schema_core_probe (id integer);
create sequence public.schema_core_probe_seq;
create function public.schema_core_probe_fn() returns integer language sql as 'select 1';

select ok(not has_table_privilege('anon', 'public.schema_core_probe', 'select,insert,update,delete,references,trigger'), 'a new public table grants nothing to anon');
select ok(not has_table_privilege('authenticated', 'public.schema_core_probe', 'select,insert,update,delete,references,trigger'), 'a new public table grants nothing to authenticated');
select ok(not has_sequence_privilege('anon', 'public.schema_core_probe_seq', 'usage,select,update'), 'a new public sequence grants nothing to anon');
select ok(not has_sequence_privilege('authenticated', 'public.schema_core_probe_seq', 'usage,select,update'), 'a new public sequence grants nothing to authenticated');
select ok(not has_function_privilege('anon', 'public.schema_core_probe_fn()', 'execute'), 'a new function is not executable by anon');
select ok(not has_function_privilege('authenticated', 'public.schema_core_probe_fn()', 'execute'), 'a new function is not executable by authenticated, so public holds no execute either');

select has_table('public', t, 'public.' || t || ' exists')
from unnest(array['settings', 'employees', 'employee_roles', 'pay_plans', 'customers', 'customer_ownerships', 'container_types', 'products', 'prices', 'drawer_sessions', 'trips', 'trip_lines']::name[]) as t;

select columns_are('public', tbl, array_agg(col order by ord), 'public.' || tbl || ' has exactly the final Knex columns')
from core_columns
group by tbl
order by min(ord);

select has_column('public', tbl, col, tbl || '.' || col || ' exists')
from core_columns
order by ord;

select col_type_is('public', tbl, col, typ, tbl || '.' || col || ' is ' || typ)
from core_columns
order by ord;

select case
  when is_not_null then col_not_null('public', tbl, col, tbl || '.' || col || ' is not null')
  else col_is_null('public', tbl, col, tbl || '.' || col || ' is nullable')
end
from core_columns
order by ord;

select case
  when default_expr is null then col_hasnt_default('public', tbl, col, tbl || '.' || col || ' has no default')
  else col_default_is('public', tbl, col, default_expr, tbl || '.' || col || ' defaults to ' || default_expr)
end
from core_columns
order by ord;

select col_is_pk('public', 'settings', array['key', 'effective_from']::name[], 'settings pk (key, effective_from)');
select col_is_pk('public', 'employees', array['id']::name[], 'employees pk id');
select col_is_pk('public', 'employee_roles', array['employee_id', 'role']::name[], 'employee_roles pk (employee_id, role)');
select col_is_pk('public', 'pay_plans', array['id']::name[], 'pay_plans pk id');
select col_is_pk('public', 'customers', array['id']::name[], 'customers pk id');
select col_is_pk('public', 'customer_ownerships', array['id']::name[], 'customer_ownerships pk id');
select col_is_pk('public', 'container_types', array['code']::name[], 'container_types pk code');
select col_is_pk('public', 'products', array['id']::name[], 'products pk id');
select col_is_pk('public', 'prices', array['product_id', 'effective_from']::name[], 'prices pk (product_id, effective_from)');
select col_is_pk('public', 'drawer_sessions', array['id']::name[], 'drawer_sessions pk id');
select col_is_pk('public', 'trips', array['id']::name[], 'trips pk id');
select col_is_pk('public', 'trip_lines', array['trip_id', 'product_id']::name[], 'trip_lines pk (trip_id, product_id)');

select fk_ok('public', 'employees', 'id', 'auth', 'users', 'id', 'employees.id references auth.users.id');
select fk_ok('public', 'employee_roles', 'employee_id', 'public', 'employees', 'id', 'employee_roles.employee_id references employees');
select fk_ok('public', 'pay_plans', 'employee_id', 'public', 'employees', 'id', 'pay_plans.employee_id references employees');
select fk_ok('public', 'customers', 'rider_id', 'public', 'employees', 'id', 'customers.rider_id references employees');
select fk_ok('public', 'customer_ownerships', 'customer_id', 'public', 'customers', 'id', 'customer_ownerships.customer_id references customers');
select fk_ok('public', 'customer_ownerships', 'rider_id', 'public', 'employees', 'id', 'customer_ownerships.rider_id references employees');
select fk_ok('public', 'customer_ownerships', 'by_employee_id', 'public', 'employees', 'id', 'customer_ownerships.by_employee_id references employees');
select fk_ok('public', 'products', 'container_type', 'public', 'container_types', 'code', 'products.container_type references container_types.code');
select fk_ok('public', 'prices', 'product_id', 'public', 'products', 'id', 'prices.product_id references products');
select fk_ok('public', 'drawer_sessions', 'cashier_id', 'public', 'employees', 'id', 'drawer_sessions.cashier_id references employees');
select fk_ok('public', 'trips', 'rider_id', 'public', 'employees', 'id', 'trips.rider_id references employees');
select fk_ok('public', 'trips', 'created_by', 'public', 'employees', 'id', 'trips.created_by references employees');
select fk_ok('public', 'trips', 'reconciled_by', 'public', 'employees', 'id', 'trips.reconciled_by references employees');
select fk_ok('public', 'trips', 'received_by', 'public', 'employees', 'id', 'trips.received_by references employees');
select fk_ok('public', 'trips', 'received_drawer_session_id', 'public', 'drawer_sessions', 'id', 'trips.received_drawer_session_id references drawer_sessions');
select fk_ok('public', 'trip_lines', 'trip_id', 'public', 'trips', 'id', 'trip_lines.trip_id references trips');
select fk_ok('public', 'trip_lines', 'product_id', 'public', 'products', 'id', 'trip_lines.product_id references products');

select is(
  (select confdeltype::text from pg_constraint where conrelid = 'public.employees'::regclass and confrelid = 'auth.users'::regclass),
  'r',
  'employees.id -> auth.users is on delete restrict'
);
select is(
  (select confdeltype::text from pg_constraint where conrelid = 'public.employee_roles'::regclass and confrelid = 'public.employees'::regclass),
  'c',
  'employee_roles.employee_id -> employees is on delete cascade (Knex onDelete CASCADE)'
);

select has_index('public', 'employees', 'employees_pkey', array['id']::name[], 'employees.id fk is covered by the pk');
select has_index('public', 'employee_roles', 'employee_roles_pkey', array['employee_id', 'role']::name[], 'employee_roles.employee_id fk is covered by the pk');
select has_index('public', 'pay_plans', 'pay_plans_employee_id_index', array['employee_id']::name[], 'pay_plans.employee_id fk index');
select has_index('public', 'customers', 'customers_rider_id_index', array['rider_id']::name[], 'customers.rider_id fk index');
select has_index('public', 'customer_ownerships', 'customer_ownerships_customer_id_index', array['customer_id']::name[], 'customer_ownerships.customer_id fk index');
select has_index('public', 'customer_ownerships', 'customer_ownerships_rider_id_index', array['rider_id']::name[], 'customer_ownerships.rider_id fk index');
select has_index('public', 'customer_ownerships', 'customer_ownerships_by_employee_id_index', array['by_employee_id']::name[], 'customer_ownerships.by_employee_id fk index');
select has_index('public', 'products', 'products_container_type_index', array['container_type']::name[], 'products.container_type fk index');
select has_index('public', 'prices', 'prices_pkey', array['product_id', 'effective_from']::name[], 'prices.product_id fk is covered by the pk');
select has_index('public', 'drawer_sessions', 'drawer_sessions_cashier_id_index', array['cashier_id']::name[], 'drawer_sessions.cashier_id fk index');
select has_index('public', 'trips', 'trips_rider_id_index', array['rider_id']::name[], 'trips.rider_id fk index');
select has_index('public', 'trips', 'trips_created_by_index', array['created_by']::name[], 'trips.created_by fk index');
select has_index('public', 'trips', 'trips_reconciled_by_index', array['reconciled_by']::name[], 'trips.reconciled_by fk index');
select has_index('public', 'trips', 'trips_received_by_index', array['received_by']::name[], 'trips.received_by fk index');
select has_index('public', 'trips', 'trips_received_drawer_session_id_index', array['received_drawer_session_id']::name[], 'trips.received_drawer_session_id fk index');
select has_index('public', 'trip_lines', 'trip_lines_pkey', array['trip_id', 'product_id']::name[], 'trip_lines.trip_id fk is covered by the pk');
select has_index('public', 'trip_lines', 'trip_lines_product_id_index', array['product_id']::name[], 'trip_lines.product_id fk index');

select has_index('public', t, t || '_updated_at_index', array['updated_at']::name[], t || '.updated_at sync cursor index (record helper)')
from unnest(array['employees', 'pay_plans', 'customers', 'customer_ownerships', 'products', 'drawer_sessions', 'trips']::name[]) as t;

select has_index('public', 'employees', 'employees_last_name_first_name_index', array['last_name', 'first_name']::name[], 'employees (last_name, first_name) index');
select has_index('public', 'customers', 'customers_last_name_first_name_index', array['last_name', 'first_name']::name[], 'customers (last_name, first_name) index');
select index_is_unique('public', 'employees', 'employees_username_unique', 'employees_username_unique is a unique index');
select col_is_unique('public', 'customers', array['phone']::name[], 'customers.phone is unique');

select has_trigger('public', t, 'touch_updated_at', t || ' has the touch_updated_at trigger')
from unnest(array['employees', 'pay_plans', 'customers', 'customer_ownerships', 'products', 'drawer_sessions', 'trips']::name[]) as t;

select trigger_is('public', t, 'touch_updated_at', 'app', 'touch_updated_at', t || '.touch_updated_at calls app.touch_updated_at()')
from unnest(array['employees', 'pay_plans', 'customers', 'customer_ownerships', 'products', 'drawer_sessions', 'trips']::name[]) as t;

create temp table core_ids as
select gen_random_uuid() as owner_id, gen_random_uuid() as other_id, gen_random_uuid() as ghost_id, gen_random_uuid() as customer_id, md5(random()::text) as username_suffix;

insert into auth.users (id) select owner_id from core_ids;
insert into auth.users (id) select other_id from core_ids;

select set_config('wrs.now', '2026-12-09T16:00:00.000Z', true);

insert into public.employees (id, updated_at, username, hire_date, first_name, last_name)
select owner_id, '2000-01-01T00:00:00Z', 'Owner' || username_suffix, '2026-01-05', 'Ana', 'Reyes' from core_ids;

select is(
  (select created_at from public.employees e join core_ids i on e.id = i.owner_id),
  '2026-12-09 16:00:00+00'::timestamptz,
  'created_at defaults to business time: wrs.now 2026-12-09T16:00:00Z (Manila 2026-12-10 00:00) is stored as is'
);

select throws_ok(
  $$insert into public.employees (id, username, hire_date, first_name, last_name) select other_id, 'owner' || username_suffix, '2026-01-05', 'Bea', 'Cruz' from core_ids$$,
  '23505',
  'duplicate key value violates unique constraint "employees_username_unique"',
  'usernames Owner and owner collide on employees_username_unique (MySQL _ci)'
);

select throws_ok(
  $$insert into public.employees (id, username, hire_date, first_name, last_name) select ghost_id, 'ghost', '2026-01-05', 'Cy', 'Uy' from core_ids$$,
  '23503',
  null,
  'an employee id with no auth.users row is rejected'
);

update public.employees set first_name = first_name where id = (select owner_id from core_ids);

select is(
  (select updated_at from public.employees e join core_ids i on e.id = i.owner_id),
  '2000-01-01 00:00:00+00'::timestamptz,
  'a no-op update (first_name = first_name) keeps updated_at 2000-01-01T00:00:00Z, like MySQL ON UPDATE'
);

update public.employees set first_name = 'Anna' where id = (select owner_id from core_ids);

select is(
  (select updated_at from public.employees e join core_ids i on e.id = i.owner_id),
  now()::timestamptz(3),
  'a real change (Ana -> Anna) moves updated_at from 2000-01-01T00:00:00Z to now()'
);

select col_has_check('public', 'pay_plans', 'rest_weekday', 'pay_plans.rest_weekday has the tinyint unsigned check');
select col_has_check('public', 'customers', 'delivery_interval_days', 'customers.delivery_interval_days has the smallint unsigned check');

select throws_ok(
  $$insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, effective_from, rest_weekday) select gen_random_uuid(), owner_id, 'daily', 'per_day', 50000, '2026-01-05', 256 from core_ids$$,
  '23514',
  null,
  'rest_weekday 256 exceeds tinyint unsigned max 255'
);

select lives_ok(
  $$insert into public.customers (id, first_name, last_name, phone, address, delivery_interval_days) select customer_id, 'Lito', 'Peña', '09170000000', 'Purok 1', 65535 from core_ids$$,
  'delivery_interval_days 65535 is the smallint unsigned max'
);

select throws_ok(
  $$insert into public.customers (id, first_name, last_name, phone, address, delivery_interval_days) select gen_random_uuid(), 'Mia', 'Santos', '09170000001', 'Purok 2', 65536 from core_ids$$,
  '23514',
  null,
  'delivery_interval_days 65536 exceeds smallint unsigned max 65535'
);

select is(
  (select status::text from public.customers c join core_ids i on c.id = i.customer_id),
  'active',
  'customers.status defaults to active'
);

select * from finish();
rollback;
