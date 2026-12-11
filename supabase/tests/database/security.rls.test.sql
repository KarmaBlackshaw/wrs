begin;
create extension if not exists pgtap with schema extensions;

select plan(518);

create temp table rls_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.rid(label text)
returns uuid
language sql
as $$
  insert into rls_ids (label) values (rid.label) on conflict do nothing;
  select i.id from rls_ids i where i.label = rid.label;
$$;

create temp table rls_personas (
  label text primary key,
  role public.role not null,
  is_active boolean not null,
  has_employee boolean not null,
  username text not null
);

insert into rls_personas (label, role, is_active, has_employee, username)
select p.label, p.role::public.role, p.is_active, p.has_employee, 'Rls_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values
  ('owner', 'owner', true, true),
  ('cashier', 'cashier', true, true),
  ('rider', 'rider', true, true),
  ('rider_b', 'rider', true, true),
  ('washer', 'washer', true, true),
  ('helper', 'helper', true, true),
  ('inactive', 'owner', false, true),
  ('ghost', 'owner', true, false)
) as p (label, role, is_active, has_employee);

create temp table rls_selves (label text primary key);

insert into rls_selves (label) values ('rider'), ('rider_b');

create temp table rls_rows (
  table_name text not null,
  label text not null,
  row_key jsonb not null,
  primary key (table_name, label)
);

create temp table rls_matrix (
  table_name text primary key,
  rule text not null,
  owner text not null,
  cashier text not null,
  rider text not null,
  washer text not null,
  helper text not null,
  inactive text not null,
  ghost text not null
);

insert into rls_matrix (table_name, rule, owner, cashier, rider, washer, helper, inactive, ghost) values
  ('settings', 'O', 'row', '', '', '', '', '', ''),
  ('employees', 'O, C; self (id)', 'rider,rider_b', 'rider,rider_b', 'rider', '', '', '', ''),
  ('permissions', 'A (any active employee)', 'row', 'row', 'row', 'row', 'row', '', ''),
  ('roles', 'O (staff.view); self (own_role_id)', 'cashier,helper,owner,rider,washer', 'cashier', 'rider', 'washer', 'helper', 'owner', ''),
  ('role_permissions', 'O (staff.view); self (own_role_id)', 'cashier,helper,owner,rider,washer', 'cashier', 'rider', 'washer', 'helper', 'owner', ''),
  ('employee_permission_overrides', 'O (staff.view); self (employee_id)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('pay_plans', 'O; self (employee_id)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('customers', 'O, C, R', 'row', 'row', 'row', '', '', '', ''),
  ('customer_ownerships', 'O; R where rider_id = self', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('container_types', 'A (any active employee)', 'row', 'row', 'row', 'row', 'row', '', ''),
  ('products', 'A (any active employee)', 'row', 'row', 'row', 'row', 'row', '', ''),
  ('prices', 'A (any active employee)', 'row', 'row', 'row', 'row', 'row', '', ''),
  ('drawer_sessions', 'O; C where cashier_id = self (a rider named as cashier_id holds no sales.counter)', 'cashier,rider', 'cashier', '', '', '', '', ''),
  ('trips', 'O, C; R where rider_id = self (A3: a rider cannot read another rider''s trips)', 'rider,rider_b', 'rider,rider_b', 'rider', '', '', '', ''),
  ('trip_lines', 'O, C; R via own trip', 'rider,rider_b', 'rider,rider_b', 'rider', '', '', '', ''),
  ('deliveries', 'O, C; R via own trip', 'rider,rider_b', 'rider,rider_b', 'rider', '', '', '', ''),
  ('delivery_lines', 'O, C; R via own trip', 'rider,rider_b', 'rider,rider_b', 'rider', '', '', '', ''),
  ('walk_in_sales', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('walk_in_sale_lines', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('deposit_entries', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('container_movements', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('container_counts', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('consumables', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('product_usages', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('stock_entries', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('expense_categories', 'O, C', 'row', 'row', '', '', '', '', ''),
  ('payments', 'O, C; self (collected_by)', 'rider,rider_b', 'rider,rider_b', 'rider', '', '', '', ''),
  ('shortages', 'O, C; self (employee_id)', 'rider,rider_b', 'rider,rider_b', 'rider', '', '', '', ''),
  ('meter_readings', 'O, C, W, H', 'row', 'row', '', 'row', 'row', '', ''),
  ('water_readings', 'O, C, W, H', 'row', 'row', '', 'row', 'row', '', ''),
  ('maintenance_logs', 'O', 'row', '', '', '', '', '', ''),
  ('credit_adjustments', 'O', 'row', '', '', '', '', '', ''),
  ('lab_tests', 'O', 'row', '', '', '', '', '', ''),
  ('expenses', 'O; self (paid_by)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('pay_runs', 'O; self via own pay_lines', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('pay_lines', 'O; self (A3: a non-owner sees only own pay_lines)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('pay_line_adjustments', 'O; self (employee_id)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('loans', 'O; self (employee_id)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('installments', 'O; self via loan', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('voids', 'O; self (requested_by)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('void_refunds', 'O; self via void', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('files', 'self (uploaded_by); O via app.can_read_file (lab test and loan authorization files)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('approval_requests', 'O; self (requested_by)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('absences', 'O; self (employee_id)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('coverage_assignments', 'O; R where covering_rider_id = self', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('client_ops', 'O; self (employee_id)', 'rider,rider_b', '', 'rider', '', '', '', ''),
  ('sync_conflicts', 'O; self (employee_id)', 'rider,rider_b', '', 'rider', '', '', '', '');

grant select on rls_rows, rls_matrix to authenticated, anon;

create function pg_temp.visible_as(persona text, table_name text)
returns text
language plpgsql
as $$
declare
  seen text;
begin
  if visible_as.persona = 'anon' then
    perform pg_temp.as_anon();
  else
    perform pg_temp.as_employee(pg_temp.rid(p.label), p.role::text)
    from pg_temp.rls_personas p
    where p.label = visible_as.persona;
  end if;

  begin
    execute format(
      $sql$select coalesce(string_agg(r.label, ',' order by r.label collate "C"), '') from pg_temp.rls_rows r where r.table_name = $1 and exists (select 1 from public.%I x where to_jsonb(x) @> r.row_key)$sql$,
      visible_as.table_name
    ) into seen using visible_as.table_name;
  exception when insufficient_privilege then
    seen := 'denied';
  end;

  perform pg_temp.as_postgres();

  return seen;
end;
$$;

do $$
declare
  persona record;
begin
  for persona in select p.label, p.username from rls_personas p where p.has_employee loop
    perform app.auth_user_create(pg_temp.rid(persona.label), persona.username, 'pass-' || persona.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active, role_id)
select pg_temp.rid(p.label), p.username, date '2026-01-05', initcap(replace(p.label, '_', ' ')), 'Matrix', p.is_active, pg_temp.builtin_role_id(p.role)
from rls_personas p
where p.has_employee;

insert into public.employee_permission_overrides (employee_id, permission, effect)
values
  (pg_temp.rid('rider'), 'receipts.view', 'grant'),
  (pg_temp.rid('rider_b'), 'trips.drive', 'remove');

insert into public.settings (key, value, effective_from)
values ('rls.' || pg_temp.rid('settings.row'), '1'::jsonb, timestamptz '2026-01-05 00:00:00+08');

insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, effective_from)
select pg_temp.rid('pay_plans.' || s.label), pg_temp.rid(s.label), 'daily', 'per_day', 500, date '2026-01-05'
from rls_selves s;

insert into public.customers (id, first_name, last_name, phone, address)
values (pg_temp.rid('customers.row'), 'Matrix', 'Customer', 'rls-' || left(pg_temp.rid('customers.row')::text, 8), 'Matrix Street');

insert into public.customer_ownerships (id, customer_id, rider_id, event, by_employee_id)
select pg_temp.rid('customer_ownerships.' || s.label), pg_temp.rid('customers.row'), pg_temp.rid(s.label), 'assigned', pg_temp.rid('owner')
from rls_selves s;

insert into public.container_types (code, deliverable, deposit_amount)
values ('rls' || left(pg_temp.rid('container_types.row')::text, 8), true, 150);

insert into public.products (id, name, kind, container_type)
values (pg_temp.rid('products.row'), 'Matrix Refill', 'refill', 'rls' || left(pg_temp.rid('container_types.row')::text, 8));

insert into public.prices (product_id, amount, effective_from)
values (pg_temp.rid('products.row'), 25, timestamptz '2026-01-05 00:00:00+08');

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
select pg_temp.rid('drawer_sessions.' || d.label), pg_temp.rid(d.label), timestamptz '2026-01-05 08:00:00+08', 1000
from (values ('cashier'), ('rider')) as d (label);

insert into public.trips (id, rider_id, created_by, loaded_at)
select pg_temp.rid('trips.' || s.label), pg_temp.rid(s.label), pg_temp.rid('cashier'), timestamptz '2026-01-05 09:00:00+08'
from rls_selves s;

insert into public.trip_lines (trip_id, product_id, loaded)
select pg_temp.rid('trips.' || s.label), pg_temp.rid('products.row'), 10
from rls_selves s;

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type)
select pg_temp.rid('deliveries.' || s.label), pg_temp.rid('trips.' || s.label), pg_temp.rid('customers.row'), 50, 'cash'
from rls_selves s;

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
select pg_temp.rid('deliveries.' || s.label), pg_temp.rid('products.row'), 2, 25
from rls_selves s;

insert into public.walk_in_sales (id, drawer_session_id, amount, payment_type)
values (pg_temp.rid('walk_in_sales.row'), pg_temp.rid('drawer_sessions.cashier'), 25, 'cash');

insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price)
values (pg_temp.rid('walk_in_sales.row'), pg_temp.rid('products.row'), 1, 25);

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by)
values (pg_temp.rid('deposit_entries.row'), pg_temp.rid('customers.row'), 'rls' || left(pg_temp.rid('container_types.row')::text, 8), 1, 150, 'collected', pg_temp.rid('cashier'));

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, created_by)
values (pg_temp.rid('container_movements.row'), 'purchased', 'rls' || left(pg_temp.rid('container_types.row')::text, 8), 5, false, 'external', 'station', pg_temp.rid('owner'));

insert into public.container_counts (id, date, container_type, "full", empty, expected_full, expected_empty, created_by)
values (pg_temp.rid('container_counts.row'), date '2026-01-05', 'rls' || left(pg_temp.rid('container_types.row')::text, 8), 3, 2, 3, 2, pg_temp.rid('cashier'));

insert into public.consumables (id, name, unit, kind)
values (pg_temp.rid('consumables.row'), 'Matrix Filter', 'pc', 'maintenance');

insert into public.product_usages (product_id, consumable_id, qty_per_unit)
values (pg_temp.rid('products.row'), pg_temp.rid('consumables.row'), 1);

insert into public.stock_entries (id, consumable_id, qty, created_by, kind)
values (pg_temp.rid('stock_entries.row'), pg_temp.rid('consumables.row'), 4, pg_temp.rid('owner'), 'restock');

insert into public.expense_categories (id, name)
values (pg_temp.rid('expense_categories.row'), 'Matrix Category');

insert into public.payments (id, customer_id, amount, collected_by, source)
select pg_temp.rid('payments.' || s.label), pg_temp.rid('customers.row'), 50, pg_temp.rid(s.label), 'trip'
from rls_selves s;

insert into public.shortages (id, employee_id, source, ref_id)
select pg_temp.rid('shortages.' || s.label), pg_temp.rid(s.label), 'trip', pg_temp.rid('trips.' || s.label)
from rls_selves s;

insert into public.meter_readings (id, liters, at, logged_by)
values (pg_temp.rid('meter_readings.row'), 1200, timestamptz '2026-01-05 07:00:00+08', pg_temp.rid('washer'));

insert into public.water_readings (id, tds, at, logged_by)
values (pg_temp.rid('water_readings.row'), 8.5, timestamptz '2026-01-05 07:00:00+08', pg_temp.rid('helper'));

insert into public.maintenance_logs (id, consumable_id, at, meter_liters, logged_by)
values (pg_temp.rid('maintenance_logs.row'), pg_temp.rid('consumables.row'), timestamptz '2026-01-05 07:30:00+08', 1200, pg_temp.rid('owner'));

insert into public.credit_adjustments (id, customer_id, amount, reason, created_by)
values (pg_temp.rid('credit_adjustments.row'), pg_temp.rid('customers.row'), 100, 'Matrix adjustment', pg_temp.rid('owner'));

insert into public.files (id, original_name, mime, size, uploaded_by)
select pg_temp.rid('files.' || s.label), 'matrix.png', 'image/png', 10, pg_temp.rid(s.label)
from rls_selves s;

insert into public.lab_tests (id, type, date, result, next_due, created_by, file_id)
values (pg_temp.rid('lab_tests.row'), 'Bacteriological', date '2026-01-05', 'Passed', date '2026-02-05', pg_temp.rid('owner'), pg_temp.rid('files.rider'));

insert into public.expenses (id, category_id, amount, date, paid_by, source)
select pg_temp.rid('expenses.' || s.label), pg_temp.rid('expense_categories.row'), 100, date '2026-01-05', pg_temp.rid(s.label), 'owner'
from rls_selves s;

insert into public.pay_runs (id, frequency, period_start, period_end)
select pg_temp.rid('pay_runs.' || s.label), 'weekly', date '2026-01-05', date '2026-01-11'
from rls_selves s;

insert into public.pay_lines (run_id, employee_id, base, deductions, net)
select pg_temp.rid('pay_runs.' || s.label), pg_temp.rid(s.label), 3000, '[]'::jsonb, 3000
from rls_selves s;

insert into public.pay_line_adjustments (id, run_id, employee_id, amount, reason, created_by)
select pg_temp.rid('pay_line_adjustments.' || s.label), pg_temp.rid('pay_runs.' || s.label), pg_temp.rid(s.label), 100, 'Matrix bonus', pg_temp.rid('owner')
from rls_selves s;

insert into public.loans (id, employee_id, type, principal, authorization_file_id)
select pg_temp.rid('loans.' || s.label), pg_temp.rid(s.label), 'advance', 1000, case when s.label = 'rider_b' then pg_temp.rid('files.rider_b') end
from rls_selves s;

insert into public.installments (loan_id, seq, due, principal_part, interest_part)
select pg_temp.rid('loans.' || s.label), 1, date '2026-01-11', 1000, 0
from rls_selves s;

insert into public.voids (id, ref_type, ref_id, reason, requested_by, status, amount)
select pg_temp.rid('voids.' || s.label), 'delivery', pg_temp.rid('deliveries.' || s.label), 'Matrix void', pg_temp.rid(s.label), 'pending', 50
from rls_selves s;

insert into public.void_refunds (id, void_id, amount, method, created_by)
select pg_temp.rid('void_refunds.' || s.label), pg_temp.rid('voids.' || s.label), 50, 'cash', pg_temp.rid('owner')
from rls_selves s;

insert into public.approval_requests (id, kind, customer_id, requested_by)
select pg_temp.rid('approval_requests.' || s.label), 'waiver', pg_temp.rid('customers.row'), pg_temp.rid(s.label)
from rls_selves s;

insert into public.absences (id, employee_id, "from", "to", created_by)
select pg_temp.rid('absences.' || s.label), pg_temp.rid(s.label), date '2026-01-06', date '2026-01-07', pg_temp.rid('owner')
from rls_selves s;

insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id)
select pg_temp.rid('absences.' || c.absent), pg_temp.rid('customers.row'), pg_temp.rid(c.label)
from (values ('rider', 'rider_b'), ('rider_b', 'rider')) as c (label, absent);

insert into public.client_ops (id, employee_id, kind, status)
select pg_temp.rid('client_ops.' || s.label), pg_temp.rid(s.label), 'delivery.create', 'applied'
from rls_selves s;

insert into public.sync_conflicts (id, client_op_id, employee_id, op_kind, codes, payload)
select pg_temp.rid('sync_conflicts.' || s.label), pg_temp.rid('client_ops.' || s.label), pg_temp.rid(s.label), 'delivery.create', '[]'::jsonb, '{}'::jsonb
from rls_selves s;

insert into rls_rows (table_name, label, row_key)
select t.table_name, s.label, jsonb_build_object('id', pg_temp.rid(t.table_name || '.' || s.label))
from (values
  ('pay_plans'), ('customer_ownerships'), ('trips'), ('deliveries'), ('payments'), ('shortages'),
  ('expenses'), ('pay_runs'), ('pay_line_adjustments'), ('loans'), ('voids'), ('void_refunds'),
  ('files'), ('approval_requests'), ('absences'), ('client_ops'), ('sync_conflicts')
) as t (table_name)
cross join rls_selves s;

insert into rls_rows (table_name, label, row_key)
select t.table_name, 'row', jsonb_build_object('id', pg_temp.rid(t.table_name || '.row'))
from (values
  ('customers'), ('products'), ('walk_in_sales'), ('deposit_entries'), ('container_movements'),
  ('container_counts'), ('consumables'), ('stock_entries'), ('expense_categories'),
  ('meter_readings'), ('water_readings'), ('maintenance_logs'), ('lab_tests'), ('credit_adjustments')
) as t (table_name);

insert into rls_rows (table_name, label, row_key)
select 'drawer_sessions', d.label, jsonb_build_object('id', pg_temp.rid('drawer_sessions.' || d.label))
from (values ('cashier'), ('rider')) as d (label);

insert into rls_rows (table_name, label, row_key)
select k.table_name, s.label, jsonb_build_object(k.key_column, pg_temp.rid(k.id_prefix || s.label))
from (values
  ('employees', 'id', ''),
  ('employee_permission_overrides', 'employee_id', ''),
  ('trip_lines', 'trip_id', 'trips.'),
  ('delivery_lines', 'delivery_id', 'deliveries.'),
  ('pay_lines', 'run_id', 'pay_runs.'),
  ('installments', 'loan_id', 'loans.'),
  ('coverage_assignments', 'covering_rider_id', '')
) as k (table_name, key_column, id_prefix)
cross join rls_selves s;

insert into rls_rows (table_name, label, row_key) values
  ('settings', 'row', jsonb_build_object('key', 'rls.' || pg_temp.rid('settings.row'))),
  ('container_types', 'row', jsonb_build_object('code', 'rls' || left(pg_temp.rid('container_types.row')::text, 8))),
  ('prices', 'row', jsonb_build_object('product_id', pg_temp.rid('products.row'))),
  ('walk_in_sale_lines', 'row', jsonb_build_object('sale_id', pg_temp.rid('walk_in_sales.row'))),
  ('product_usages', 'row', jsonb_build_object('consumable_id', pg_temp.rid('consumables.row'))),
  ('permissions', 'row', jsonb_build_object('code', 'sales.view'));

insert into rls_rows (table_name, label, row_key)
select 'roles', r.label, jsonb_build_object('id', pg_temp.builtin_role_id(r.label::public.role))
from (values ('owner'), ('cashier'), ('rider'), ('washer'), ('helper')) as r (label);

insert into rls_rows (table_name, label, row_key)
select 'role_permissions', r.label, jsonb_build_object('role_id', pg_temp.builtin_role_id(r.label::public.role), 'permission', r.permission)
from (values ('owner', 'staff.view'), ('cashier', 'sales.counter'), ('rider', 'trips.drive'), ('washer', 'inventory.logs'), ('helper', 'inventory.logs')) as r (label, permission);

select is(
  (select count(*) from pg_class c join rls_matrix m on c.oid = ('public.' || m.table_name)::regclass where c.relrowsecurity and (select count(*) from rls_rows r where r.table_name = m.table_name) > 0),
  47::bigint,
  'all 47 matrix tables have row level security enabled and at least one fixture row'
);

select is(
  pg_temp.visible_as(e.persona, m.table_name),
  e.expected,
  format('%s as %s sees [%s]: %s', m.table_name, e.persona, e.expected, m.rule)
)
from rls_matrix m
cross join lateral (values
  (1, 'owner', m.owner),
  (2, 'cashier', m.cashier),
  (3, 'rider', m.rider),
  (4, 'washer', m.washer),
  (5, 'helper', m.helper),
  (6, 'inactive', m.inactive),
  (7, 'ghost', m.ghost),
  (8, 'anon', 'denied')
) as e (seq, persona, expected)
order by m.table_name, e.seq;

select pg_temp.as_employee(pg_temp.rid('owner'), 'owner');

select throws_ok(
  format(w.statement, m.table_name, (select a.attname from pg_attribute a where a.attrelid = ('public.' || m.table_name)::regclass and a.attnum = 1)),
  '42501',
  null,
  format('authenticated owner cannot %s %s: select-only grant, no write policy', w.op, m.table_name)
)
from rls_matrix m
cross join (values
  (1, 'insert into', 'insert into public.%1$I default values'),
  (2, 'update', 'update public.%1$I set %2$I = %2$I'),
  (3, 'delete from', 'delete from public.%1$I where true')
) as w (seq, op, statement)
order by m.table_name, w.seq;

select pg_temp.as_postgres();

select * from finish();
rollback;
