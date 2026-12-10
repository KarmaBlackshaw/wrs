revoke usage on schema api, app from anon;

alter table public.settings enable row level security;
revoke all on public.settings from anon, authenticated;
grant select on public.settings to authenticated;
create policy settings_select on public.settings
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

alter table public.employees enable row level security;
revoke all on public.employees from anon, authenticated;
grant select on public.employees to authenticated;
create policy employees_select on public.employees
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or id = (select auth.uid())
  );

alter table public.employee_roles enable row level security;
revoke all on public.employee_roles from anon, authenticated;
grant select on public.employee_roles to authenticated;
create policy employee_roles_select on public.employee_roles
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or employee_id = (select auth.uid())
  );

alter table public.pay_plans enable row level security;
revoke all on public.pay_plans from anon, authenticated;
grant select on public.pay_plans to authenticated;
create policy pay_plans_select on public.pay_plans
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or employee_id = (select auth.uid())
  );

alter table public.customers enable row level security;
revoke all on public.customers from anon, authenticated;
grant select on public.customers to authenticated;
create policy customers_select on public.customers
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or (select app.has_role('rider'))
  );

alter table public.customer_ownerships enable row level security;
revoke all on public.customer_ownerships from anon, authenticated;
grant select on public.customer_ownerships to authenticated;
create policy customer_ownerships_select on public.customer_ownerships
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or ((select app.has_role('rider')) and rider_id = (select auth.uid()))
  );

alter table public.container_types enable row level security;
revoke all on public.container_types from anon, authenticated;
grant select on public.container_types to authenticated;
create policy container_types_select on public.container_types
  for select
  to authenticated
  using (
    (select app.is_active_employee())
  );

alter table public.products enable row level security;
revoke all on public.products from anon, authenticated;
grant select on public.products to authenticated;
create policy products_select on public.products
  for select
  to authenticated
  using (
    (select app.is_active_employee())
  );

alter table public.prices enable row level security;
revoke all on public.prices from anon, authenticated;
grant select on public.prices to authenticated;
create policy prices_select on public.prices
  for select
  to authenticated
  using (
    (select app.is_active_employee())
  );

alter table public.drawer_sessions enable row level security;
revoke all on public.drawer_sessions from anon, authenticated;
grant select on public.drawer_sessions to authenticated;
create policy drawer_sessions_select on public.drawer_sessions
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or ((select app.has_role('cashier')) and cashier_id = (select auth.uid()))
  );

alter table public.trips enable row level security;
revoke all on public.trips from anon, authenticated;
grant select on public.trips to authenticated;
create policy trips_select on public.trips
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or ((select app.has_role('rider')) and rider_id = (select auth.uid()))
  );

alter table public.trip_lines enable row level security;
revoke all on public.trip_lines from anon, authenticated;
grant select on public.trip_lines to authenticated;
create policy trip_lines_select on public.trip_lines
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or ((select app.has_role('rider')) and exists (select 1 from public.trips t where t.id = trip_lines.trip_id and t.rider_id = (select auth.uid())))
  );

alter table public.deliveries enable row level security;
revoke all on public.deliveries from anon, authenticated;
grant select on public.deliveries to authenticated;
create policy deliveries_select on public.deliveries
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or ((select app.has_role('rider')) and exists (select 1 from public.trips t where t.id = deliveries.trip_id and t.rider_id = (select auth.uid())))
  );

alter table public.delivery_lines enable row level security;
revoke all on public.delivery_lines from anon, authenticated;
grant select on public.delivery_lines to authenticated;
create policy delivery_lines_select on public.delivery_lines
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or ((select app.has_role('rider')) and exists (select 1 from public.deliveries d join public.trips t on t.id = d.trip_id where d.id = delivery_lines.delivery_id and t.rider_id = (select auth.uid())))
  );

alter table public.walk_in_sales enable row level security;
revoke all on public.walk_in_sales from anon, authenticated;
grant select on public.walk_in_sales to authenticated;
create policy walk_in_sales_select on public.walk_in_sales
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.walk_in_sale_lines enable row level security;
revoke all on public.walk_in_sale_lines from anon, authenticated;
grant select on public.walk_in_sale_lines to authenticated;
create policy walk_in_sale_lines_select on public.walk_in_sale_lines
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.deposit_entries enable row level security;
revoke all on public.deposit_entries from anon, authenticated;
grant select on public.deposit_entries to authenticated;
create policy deposit_entries_select on public.deposit_entries
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.container_movements enable row level security;
revoke all on public.container_movements from anon, authenticated;
grant select on public.container_movements to authenticated;
create policy container_movements_select on public.container_movements
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.container_counts enable row level security;
revoke all on public.container_counts from anon, authenticated;
grant select on public.container_counts to authenticated;
create policy container_counts_select on public.container_counts
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.consumables enable row level security;
revoke all on public.consumables from anon, authenticated;
grant select on public.consumables to authenticated;
create policy consumables_select on public.consumables
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.product_usages enable row level security;
revoke all on public.product_usages from anon, authenticated;
grant select on public.product_usages to authenticated;
create policy product_usages_select on public.product_usages
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.stock_entries enable row level security;
revoke all on public.stock_entries from anon, authenticated;
grant select on public.stock_entries to authenticated;
create policy stock_entries_select on public.stock_entries
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.expense_categories enable row level security;
revoke all on public.expense_categories from anon, authenticated;
grant select on public.expense_categories to authenticated;
create policy expense_categories_select on public.expense_categories
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
  );

alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
create policy payments_select on public.payments
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or collected_by = (select auth.uid())
  );

alter table public.shortages enable row level security;
revoke all on public.shortages from anon, authenticated;
grant select on public.shortages to authenticated;
create policy shortages_select on public.shortages
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or employee_id = (select auth.uid())
  );

alter table public.meter_readings enable row level security;
revoke all on public.meter_readings from anon, authenticated;
grant select on public.meter_readings to authenticated;
create policy meter_readings_select on public.meter_readings
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or (select app.has_role('washer'))
    or (select app.has_role('helper'))
  );

alter table public.water_readings enable row level security;
revoke all on public.water_readings from anon, authenticated;
grant select on public.water_readings to authenticated;
create policy water_readings_select on public.water_readings
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (select app.has_role('cashier'))
    or (select app.has_role('washer'))
    or (select app.has_role('helper'))
  );

alter table public.maintenance_logs enable row level security;
revoke all on public.maintenance_logs from anon, authenticated;
grant select on public.maintenance_logs to authenticated;
create policy maintenance_logs_select on public.maintenance_logs
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

alter table public.lab_tests enable row level security;
revoke all on public.lab_tests from anon, authenticated;
grant select on public.lab_tests to authenticated;
create policy lab_tests_select on public.lab_tests
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

alter table public.expenses enable row level security;
revoke all on public.expenses from anon, authenticated;
grant select on public.expenses to authenticated;
create policy expenses_select on public.expenses
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or paid_by = (select auth.uid())
  );

alter table public.pay_runs enable row level security;
revoke all on public.pay_runs from anon, authenticated;
grant select on public.pay_runs to authenticated;
create policy pay_runs_select on public.pay_runs
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or exists (select 1 from public.pay_lines pl where pl.run_id = pay_runs.id and pl.employee_id = (select auth.uid()))
  );

alter table public.pay_lines enable row level security;
revoke all on public.pay_lines from anon, authenticated;
grant select on public.pay_lines to authenticated;
create policy pay_lines_select on public.pay_lines
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or employee_id = (select auth.uid())
  );

alter table public.pay_line_adjustments enable row level security;
revoke all on public.pay_line_adjustments from anon, authenticated;
grant select on public.pay_line_adjustments to authenticated;
create policy pay_line_adjustments_select on public.pay_line_adjustments
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or employee_id = (select auth.uid())
  );

alter table public.loans enable row level security;
revoke all on public.loans from anon, authenticated;
grant select on public.loans to authenticated;
create policy loans_select on public.loans
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or employee_id = (select auth.uid())
  );

alter table public.installments enable row level security;
revoke all on public.installments from anon, authenticated;
grant select on public.installments to authenticated;
create policy installments_select on public.installments
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or exists (select 1 from public.loans l where l.id = installments.loan_id and l.employee_id = (select auth.uid()))
  );

alter table public.voids enable row level security;
revoke all on public.voids from anon, authenticated;
grant select on public.voids to authenticated;
create policy voids_select on public.voids
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or requested_by = (select auth.uid())
  );

alter table public.void_refunds enable row level security;
revoke all on public.void_refunds from anon, authenticated;
grant select on public.void_refunds to authenticated;
create policy void_refunds_select on public.void_refunds
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or exists (select 1 from public.voids v where v.id = void_refunds.void_id and v.requested_by = (select auth.uid()))
  );

alter table public.files enable row level security;
revoke all on public.files from anon, authenticated;
grant select on public.files to authenticated;
create policy files_select on public.files
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or uploaded_by = (select auth.uid())
  );

alter table public.approval_requests enable row level security;
revoke all on public.approval_requests from anon, authenticated;
grant select on public.approval_requests to authenticated;
create policy approval_requests_select on public.approval_requests
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or requested_by = (select auth.uid())
  );

alter table public.absences enable row level security;
revoke all on public.absences from anon, authenticated;
grant select on public.absences to authenticated;
create policy absences_select on public.absences
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or employee_id = (select auth.uid())
  );

alter table public.coverage_assignments enable row level security;
revoke all on public.coverage_assignments from anon, authenticated;
grant select on public.coverage_assignments to authenticated;
create policy coverage_assignments_select on public.coverage_assignments
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or ((select app.has_role('rider')) and covering_rider_id = (select auth.uid()))
  );

alter table public.client_ops enable row level security;
revoke all on public.client_ops from anon, authenticated;
grant select on public.client_ops to authenticated;
create policy client_ops_select on public.client_ops
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or employee_id = (select auth.uid())
  );

alter table public.sync_conflicts enable row level security;
revoke all on public.sync_conflicts from anon, authenticated;
grant select on public.sync_conflicts to authenticated;
create policy sync_conflicts_select on public.sync_conflicts
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or employee_id = (select auth.uid())
  );
