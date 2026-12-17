begin;
create extension if not exists pgtap with schema extensions;

select plan(28);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

insert into storage.objects (bucket_id, name, metadata)
select 'files', seed.scoped_id(34, n)::text, '{"mimetype":"application/pdf","size":193}'::jsonb
from generate_series(1, 4) as n;

do $$
begin
  perform pg_temp.clear_pay_runs(array['daily', 'semi_monthly']::public.pay_frequency[]);
  delete from public.meter_readings m where m.at <= seed.run_now();
  perform seed.run_history();
  perform pg_temp.as_postgres();
end;
$$;

select is((select count(*) from public.employees e where seed.in_scope(e.id)), 7::bigint, 'the seed scope has its own copy of the 7 reference employees');
select is((select count(*) from public.customers c where seed.in_scope(c.id)), 16::bigint, 'the seed scope has its 15 reference customers plus 1 waiver-request customer');
select is((select count(*) from public.products), 8::bigint, 'reference has 6 products plus the 2 variations 14_pricing adds');
select is((select count(*) from public.consumables), 7::bigint, 'reference has 7 consumables');

select is((select count(*) from public.drawer_sessions where cashier_id = seed.scoped_id(1, 2)), 46::bigint, '45-day history creates 46 drawer sessions');
select is((select count(*) from public.drawer_sessions where cashier_id = seed.scoped_id(1, 2) and closed_at is not null), 45::bigint, 'all 45 prior drawer sessions are closed');
select is((select count(*) from public.drawer_sessions where cashier_id = seed.scoped_id(1, 2) and closed_at is null), 1::bigint, 'today drawer session remains open');

select is(
  (
    select count(*)
    from public.deliveries d
    join public.trips t on t.id = d.trip_id
    where not exists (
      select 1
      from public.employee_roles er
      where er.employee_id = t.rider_id and er.role = 'rider'
    )
  ),
  0::bigint,
  'every delivery trip belongs to a rider holding the rider role'
);

select is((select count(*) >= 1 from public.trips), true, 'trips seeded');
select is((select count(*) >= 1 from public.deliveries), true, 'deliveries seeded');
select is((select count(*) >= 1 from public.walk_in_sales), true, 'walk_in_sales seeded');
select is((select count(*) >= 1 from public.payments), true, 'payments seeded');
select is((select count(*) >= 1 from public.container_counts), true, 'container_counts seeded');
select is((select count(*) >= 1 from public.meter_readings), true, 'meter_readings seeded');
select is((select count(*) >= 1 from public.water_readings), true, 'water_readings seeded');
select is((select count(*) >= 1 from public.maintenance_logs), true, 'maintenance_logs seeded');
select is((select count(*) >= 1 from public.expenses), true, 'expenses seeded');
select is((select count(*) >= 1 from public.lab_tests), true, 'lab_tests seeded');
select is((select count(*) >= 1 from public.voids), true, 'voids seeded');
select is((select count(*) >= 1 from public.loans), true, 'loans seeded');
select is((select count(*) >= 1 from public.absences), true, 'absences seeded');
select is((select count(*) >= 1 from public.approval_requests), true, 'approval_requests seeded');
select is((select count(*) >= 1 from public.sync_conflicts), true, 'sync_conflicts seeded');
select is((select count(*) from public.pay_runs), 6::bigint, 'payroll hook creates 6 pay runs (4 finalized + 2 draft)');

do $$
begin
  perform pg_temp.as_employee(seed.id(1, 1), 'owner');
end;
$$;

select is(
  position('+00:00' in api.get_dashboard()::text),
  0,
  'api.get_dashboard emits no +00:00 on full history'
);

select is(
  position('+00:00' in api.list_trips('{}'::jsonb)::text),
  0,
  'api.list_trips emits no +00:00 on full history'
);

select is(
  jsonb_array_length(api.list_report_summaries('{}'::jsonb)),
  14,
  'api.list_report_summaries returns all 14 report summaries on full history'
);

select is(
  (
    select (extract(epoch from (clock_timestamp() - started)) < 8.0) and (res ->> 'status' = 'draft')
    from (
      select
        clock_timestamp() as started,
        api.recompute_pay_run((select r.id from public.pay_runs r where r.status = 'draft' order by r.period_start desc limit 1)) as res
    ) q
  ),
  true,
  'api.recompute_pay_run on 45-day seeded draft completes well under 8s statement_timeout'
);

do $$
begin
  perform pg_temp.as_postgres();
end;
$$;

select * from finish();
rollback;
