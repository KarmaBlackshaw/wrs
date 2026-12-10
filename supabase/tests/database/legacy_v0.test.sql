begin;
create extension if not exists pgtap with schema extensions;

select plan(83);

select has_table('legacy_v0', t, 'legacy_v0.' || t || ' exists')
from unnest(array['booking_items', 'booking_template_items', 'booking_templates', 'bookings', 'branches', 'container_movements', 'container_types', 'customer_addresses', 'customer_price_overrides', 'customers', 'employee_attendance', 'employees', 'items', 'maintenance_logs', 'maintenance_tasks', 'operational_expenses', 'product_pricing', 'products', 'salary_records', 'sale_lines', 'sale_payments', 'sales', 'settings', 'streets', 'tenants', 'users', 'vehicles']) as t;

select hasnt_table('public', t, 'public.' || t || ' is gone')
from unnest(array['booking_items', 'booking_template_items', 'booking_templates', 'bookings', 'branches', 'customer_addresses', 'customer_price_overrides', 'employee_attendance', 'items', 'maintenance_tasks', 'operational_expenses', 'product_pricing', 'salary_records', 'sale_lines', 'sale_payments', 'sales', 'streets', 'tenants', 'users', 'vehicles']) as t;

select has_function('legacy_v0', 'insert_default_settings', array['uuid', 'uuid'], 'legacy_v0.insert_default_settings(uuid, uuid) exists');
select has_function('legacy_v0', 'my_tenant_access', array[]::text[], 'legacy_v0.my_tenant_access() exists');
select has_function('legacy_v0', 'superadmin_tenant_overview', array['uuid'], 'legacy_v0.superadmin_tenant_overview(uuid) exists');

select hasnt_function('public', 'insert_default_settings', array['uuid', 'uuid'], 'public.insert_default_settings(uuid, uuid) is gone');
select hasnt_function('public', 'my_tenant_access', array[]::text[], 'public.my_tenant_access() is gone');
select hasnt_function('public', 'superadmin_tenant_overview', array['uuid'], 'public.superadmin_tenant_overview(uuid) is gone');

select has_type('legacy_v0', t, 'legacy_v0.' || t || ' exists')
from unnest(array['attendance_status', 'booking_cadence', 'booking_status', 'container_movement_type', 'customer_type', 'expense_category', 'maintenance_scope', 'payment_method', 'sale_source', 'sale_status', 'schedule_kind', 'subscription_plan', 'tenant_status', 'user_role']) as t;

select hasnt_type('public', t, 'public.' || t || ' is gone')
from unnest(array['attendance_status', 'booking_cadence', 'booking_status', 'customer_type', 'expense_category', 'maintenance_scope', 'sale_source', 'sale_status', 'schedule_kind', 'subscription_plan', 'tenant_status', 'user_role']) as t;

select is(
  (
    select count(*)
    from pg_class c
    cross join lateral aclexplode(c.relacl) as a
    join pg_roles r on r.oid = a.grantee
    where c.relnamespace = 'legacy_v0'::regnamespace
      and r.rolname in ('anon', 'authenticated')
  ),
  0::bigint,
  'anon and authenticated hold no privilege on any legacy_v0 relation'
);

select is(
  (
    select count(*)
    from pg_proc p
    where p.pronamespace = 'legacy_v0'::regnamespace
      and (
        has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('authenticated', p.oid, 'execute')
      )
  ),
  0::bigint,
  'anon and authenticated cannot execute any legacy_v0 function'
);

select ok(
  not has_schema_privilege('anon', 'legacy_v0', 'usage')
    and not has_schema_privilege('authenticated', 'legacy_v0', 'usage'),
  'anon and authenticated have no usage on schema legacy_v0'
);

select ok(
  not has_schema_privilege('anon', 'legacy_v0', 'create')
    and not has_schema_privilege('authenticated', 'legacy_v0', 'create'),
  'anon and authenticated cannot create in schema legacy_v0'
);

select diag(
  t || ' rows: '
  || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from legacy_v0.%I', t), false, true, '')))[1]::text
)
from unnest(array['booking_items', 'booking_template_items', 'booking_templates', 'bookings', 'branches', 'container_movements', 'container_types', 'customer_addresses', 'customer_price_overrides', 'customers', 'employee_attendance', 'employees', 'items', 'maintenance_logs', 'maintenance_tasks', 'operational_expenses', 'product_pricing', 'products', 'salary_records', 'sale_lines', 'sale_payments', 'sales', 'settings', 'streets', 'tenants', 'users', 'vehicles']) as t;

select * from finish();
rollback;
