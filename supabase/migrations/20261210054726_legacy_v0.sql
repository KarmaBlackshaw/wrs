create schema if not exists legacy_v0;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'booking_items', 'booking_template_items', 'booking_templates', 'bookings',
    'branches', 'container_movements', 'container_types', 'customer_addresses',
    'customer_price_overrides', 'customers', 'employee_attendance', 'employees',
    'items', 'maintenance_logs', 'maintenance_tasks', 'operational_expenses',
    'product_pricing', 'products', 'salary_records', 'sale_lines',
    'sale_payments', 'sales', 'settings', 'streets', 'tenants', 'users', 'vehicles'
  ]
  loop
    if to_regclass(format('public.%I', table_name)) is not null
      and to_regclass(format('legacy_v0.%I', table_name)) is null then
      execute format('alter table public.%I set schema legacy_v0', table_name);
    end if;
  end loop;
end
$$;

do $$
declare
  function_signature text;
begin
  foreach function_signature in array array[
    'insert_default_settings(uuid, uuid)',
    'my_tenant_access()',
    'superadmin_tenant_overview(uuid)'
  ]
  loop
    if to_regprocedure('public.' || function_signature) is not null
      and to_regprocedure('legacy_v0.' || function_signature) is null then
      execute format('alter function public.%s set schema legacy_v0', function_signature);
    end if;
  end loop;
end
$$;

do $$
declare
  type_name text;
begin
  foreach type_name in array array[
    'attendance_status', 'booking_cadence', 'booking_status', 'container_movement_type',
    'customer_type', 'expense_category', 'maintenance_scope', 'payment_method',
    'sale_source', 'sale_status', 'schedule_kind', 'subscription_plan',
    'tenant_status', 'user_role'
  ]
  loop
    if to_regtype(format('public.%I', type_name)) is not null
      and to_regtype(format('legacy_v0.%I', type_name)) is null then
      execute format('alter type public.%I set schema legacy_v0', type_name);
    end if;
  end loop;
end
$$;

revoke all on schema legacy_v0 from public, anon, authenticated;
revoke all on all tables in schema legacy_v0 from anon, authenticated;
revoke all on all functions in schema legacy_v0 from public, anon, authenticated;
