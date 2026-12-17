do $$
declare
  has_history boolean := false;
begin
  select (
    exists (select 1 from public.deliveries limit 1)
    or exists (select 1 from public.walk_in_sales limit 1)
    or exists (select 1 from public.payments limit 1)
    or exists (select 1 from public.drawer_sessions limit 1)
    or exists (select 1 from public.trips limit 1)
    or exists (select 1 from public.container_counts limit 1)
    or exists (select 1 from public.expenses limit 1)
    or exists (select 1 from public.loans limit 1)
    or exists (select 1 from public.voids limit 1)
    or exists (select 1 from public.shortages limit 1)
    or exists (select 1 from public.absences limit 1)
    or exists (select 1 from public.pay_runs limit 1)
    or exists (select 1 from public.sync_conflicts limit 1)
    or exists (select 1 from public.client_ops limit 1)
    or exists (select 1 from public.meter_readings limit 1)
    or exists (select 1 from public.water_readings limit 1)
    or exists (select 1 from public.lab_tests limit 1)
    or exists (select 1 from public.maintenance_logs limit 1)
  )
  into has_history;

  if has_history then
    raise notice 'history skipped';
    return;
  end if;

  perform seed.run_history();

  execute 'drop schema seed cascade';
end;
$$;
