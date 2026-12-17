alter policy absences_select on public.absences
  using (
    (select app.has_permission('payroll.view'))
    or employee_id = (select auth.uid())
  );

alter policy approval_requests_select on public.approval_requests
  using (
    (select app.has_permission('sales.customers_view'))
    or requested_by = (select auth.uid())
  );

alter policy client_ops_select on public.client_ops
  using (
    (select app.has_permission('trips.view'))
    or employee_id = (select auth.uid())
  );

alter policy consumables_select on public.consumables
  using (
    (select app.has_permission('inventory.view', 'inventory.stock', 'expenses.view', 'expenses.record', 'reports.view'))
  );

alter policy container_counts_select on public.container_counts
  using (
    (select app.has_permission('inventory.view', 'inventory.stock'))
  );

alter policy container_movements_select on public.container_movements
  using (
    (select app.has_permission('inventory.view', 'inventory.stock'))
  );

alter policy product_usages_select on public.product_usages
  using (
    (select app.has_permission('inventory.view', 'inventory.stock'))
  );

alter policy stock_entries_select on public.stock_entries
  using (
    (select app.has_permission('inventory.view', 'inventory.stock'))
  );

alter policy coverage_assignments_select on public.coverage_assignments
  using (
    (select app.has_permission('payroll.view'))
    or ((select app.has_permission('trips.drive')) and covering_rider_id = (select auth.uid()))
  );

alter policy credit_adjustments_select on public.credit_adjustments
  using (
    (select app.has_permission('receivables.view'))
  );

alter policy customer_ownerships_select on public.customer_ownerships
  using (
    (select app.has_permission('sales.customers_view'))
    or ((select app.has_permission('trips.drive')) and rider_id = (select auth.uid()))
  );

alter policy customer_prices_select on public.customer_prices
  using (
    (select app.has_permission('sales.customers_view'))
  );

alter policy customers_select on public.customers
  using (
    (select app.has_permission('sales.customers_view', 'sales.counter', 'receivables.view', 'receivables.collect', 'trips.drive', 'reports.view'))
  );

alter policy trips_select on public.trips
  using (
    (select app.has_permission('trips.view', 'trips.dispatch'))
    or ((select app.has_permission('trips.drive')) and rider_id = (select auth.uid()))
  );

alter policy trip_lines_select on public.trip_lines
  using (
    (select app.has_permission('trips.view', 'trips.dispatch'))
    or ((select app.has_permission('trips.drive')) and exists (select 1 from public.trips t where t.id = trip_lines.trip_id and t.rider_id = (select auth.uid())))
  );

alter policy deliveries_select on public.deliveries
  using (
    (select app.has_permission('trips.view', 'trips.dispatch'))
    or ((select app.has_permission('trips.drive')) and exists (select 1 from public.trips t where t.id = deliveries.trip_id and t.rider_id = (select auth.uid())))
  );

alter policy delivery_lines_select on public.delivery_lines
  using (
    (select app.has_permission('trips.view', 'trips.dispatch'))
    or ((select app.has_permission('trips.drive')) and exists (select 1 from public.deliveries d join public.trips t on t.id = d.trip_id where d.id = delivery_lines.delivery_id and t.rider_id = (select auth.uid())))
  );

alter policy deposit_entries_select on public.deposit_entries
  using (
    (select app.has_permission('receivables.view', 'sales.counter', 'receivables.collect'))
  );

alter policy drawer_sessions_select on public.drawer_sessions
  using (
    (select app.has_permission('sales.view'))
    or ((select app.has_permission('sales.counter')) and cashier_id = (select auth.uid()))
  );

alter policy employees_select on public.employees
  using (
    (select app.has_permission('staff.view', 'trips.dispatch', 'sales.counter'))
    or id = (select auth.uid())
  );

alter policy expense_categories_select on public.expense_categories
  using (
    (select app.has_permission('expenses.view', 'expenses.record'))
  );

alter policy expenses_select on public.expenses
  using (
    (select app.has_permission('expenses.view'))
    or paid_by = (select auth.uid())
  );

alter policy files_select on public.files
  using (
    uploaded_by = (select auth.uid())
    or app.can_read_file(id)
  );

alter policy installments_select on public.installments
  using (
    (select app.has_permission('payroll.view'))
    or exists (select 1 from public.loans l where l.id = installments.loan_id and l.employee_id = (select auth.uid()))
  );

alter policy loans_select on public.loans
  using (
    (select app.has_permission('payroll.view'))
    or employee_id = (select auth.uid())
  );

alter policy pay_line_adjustments_select on public.pay_line_adjustments
  using (
    (select app.has_permission('payroll.view'))
    or employee_id = (select auth.uid())
  );

alter policy pay_lines_select on public.pay_lines
  using (
    (select app.has_permission('payroll.view'))
    or employee_id = (select auth.uid())
  );

alter policy pay_plans_select on public.pay_plans
  using (
    (select app.has_permission('payroll.view', 'staff.view'))
    or employee_id = (select auth.uid())
  );

alter policy pay_runs_select on public.pay_runs
  using (
    (select app.has_permission('payroll.view'))
    or exists (select 1 from public.pay_lines pl where pl.run_id = pay_runs.id and pl.employee_id = (select auth.uid()))
  );

alter policy lab_tests_select on public.lab_tests
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy maintenance_logs_select on public.maintenance_logs
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy price_tiers_select on public.price_tiers
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy purchase_orders_select on public.purchase_orders
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy purchase_order_lines_select on public.purchase_order_lines
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy purchase_receipts_select on public.purchase_receipts
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy purchase_receipt_lines_select on public.purchase_receipt_lines
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy suppliers_select on public.suppliers
  using (
    (select app.has_permission('inventory.view'))
  );

alter policy meter_readings_select on public.meter_readings
  using (
    (select app.has_permission('inventory.view', 'inventory.logs'))
  );

alter policy water_readings_select on public.water_readings
  using (
    (select app.has_permission('inventory.view', 'inventory.logs'))
  );

alter policy payments_select on public.payments
  using (
    (select app.has_permission('receivables.view', 'receivables.collect'))
    or collected_by = (select auth.uid())
  );

alter policy receipt_businesses_select on public.receipt_businesses
  using (
    (select app.has_permission('receipts.view'))
  );

alter policy receipt_categories_select on public.receipt_categories
  using (
    (select app.has_permission('receipts.view'))
  );

alter policy receipt_tag_links_select on public.receipt_tag_links
  using (
    (select app.has_permission('receipts.view'))
  );

alter policy receipt_tags_select on public.receipt_tags
  using (
    (select app.has_permission('receipts.view'))
  );

alter policy receipts_select on public.receipts
  using (
    (select app.has_permission('receipts.view'))
  );

alter policy settings_select on public.settings
  using (
    (select app.has_permission('staff.settings'))
  );

alter policy shortages_select on public.shortages
  using (
    (select app.has_permission('payroll.view', 'trips.view', 'trips.dispatch'))
    or employee_id = (select auth.uid())
  );

alter policy sync_conflicts_select on public.sync_conflicts
  using (
    (select app.has_permission('trips.view'))
    or employee_id = (select auth.uid())
  );

alter policy voids_select on public.voids
  using (
    (select app.has_permission('sales.view'))
    or requested_by = (select auth.uid())
  );

alter policy void_refunds_select on public.void_refunds
  using (
    (select app.has_permission('sales.view'))
    or exists (select 1 from public.voids v where v.id = void_refunds.void_id and v.requested_by = (select auth.uid()))
  );

alter policy walk_in_sales_select on public.walk_in_sales
  using (
    (select app.has_permission('sales.view', 'sales.counter'))
  );

alter policy walk_in_sale_lines_select on public.walk_in_sale_lines
  using (
    (select app.has_permission('sales.view', 'sales.counter'))
  );

alter policy files_select on storage.objects
  using (
    bucket_id = 'files'
    and (
      owner_id = (select auth.uid())::text
      or case
        when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then app.can_read_file(name::uuid)
        else false
      end
    )
  );

alter policy files_unregistered_delete on storage.objects
  using (
    bucket_id = 'files'
    and (select app.has_permission('receipts.manage'))
    and app.is_unregistered_file(name)
  );

create or replace function app.attachment_record_access(record_type text, record_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := (select auth.uid());
  config public.attachment_record_types;
  is_found boolean;
  is_self boolean;
begin
  select t.* into config
  from public.attachment_record_types t
  where t.record_type = attachment_record_access.record_type;

  if not found then
    return 'none';
  end if;

  if not app.is_active_employee() then
    return 'none';
  end if;

  execute format(
    'select true, %s from public.%I where id = $1',
    case when config.owner_column is null then 'false' else format('%I = $2', config.owner_column) end,
    config.record_table
  )
  into is_found, is_self
  using attachment_record_access.record_id, viewer;

  if is_found is not true then
    return 'none';
  end if;

  if app.has_permission(variadic config.edit_permissions) or (is_self and config.self_can_edit) then
    return 'edit';
  end if;

  if app.has_permission(variadic config.view_permissions) or is_self then
    return 'view';
  end if;

  return 'none';
end;
$$;

alter policy attachments_select on public.attachments
  using (
    app.attachment_can_manage(record_type)
    or (
      deleted_at is null
      and (created_by = (select auth.uid()) or app.attachment_record_access(record_type, record_id) <> 'none')
    )
  );

create or replace function app.list_attachments(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  list_type text;
  list_record_id uuid;
  access text;
  can_remove_any boolean;
begin
  if jsonb_typeof(list_attachments.query) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.');
  end if;

  list_type := app.require_attachment_type(list_attachments.query -> 'recordType');
  list_record_id := app.require_uuid(list_attachments.query -> 'recordId', 'recordId');
  access := app.attachment_record_access(list_type, list_record_id);

  if access = 'none' then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  can_remove_any := access = 'edit' and app.attachment_can_manage(list_type);

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(app.to_attachment(v, access = 'edit' and (can_remove_any or v.created_by = actor.id)) order by v.created_at, v.id)
      from app.attachment_v v
      where v.record_type = list_type and v.record_id = list_record_id and v.deleted_at is null
    ), '[]'::jsonb),
    'canAdd', access = 'edit'
  );
end;
$$;

create or replace function app.delete_attachment(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  target public.attachments;
  access text;
begin
  select a.* into target
  from public.attachments a
  where a.id = delete_attachment.id and a.deleted_at is null
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  access := app.attachment_record_access(target.record_type, target.record_id);

  if access = 'none' and target.created_by is distinct from actor.id then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  if access <> 'edit' or not (app.attachment_can_manage(target.record_type) or target.created_by = actor.id) then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  update public.attachments a
  set deleted_at = app.now(), deleted_by = actor.id
  where a.id = target.id;

  return (select app.to_attachment(v, false) from app.attachment_v v where v.id = target.id);
end;
$$;
