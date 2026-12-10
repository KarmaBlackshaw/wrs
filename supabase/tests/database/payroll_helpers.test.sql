begin;
create extension if not exists pgtap with schema extensions;

select plan(36);

create temp table ph_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into ph_ids (label) values (did.label) on conflict do nothing;
  select i.id from ph_ids i where i.label = did.label;
$$;

do $$
begin
  perform set_config('wrs.now', '2026-09-15T04:00:00.000Z', true);

  perform app.auth_user_create(pg_temp.did('owner'), 'ph_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('rider1'), 'ph_rider1', 'pass-rider1');
  perform app.auth_user_create(pg_temp.did('rider2'), 'ph_rider2', 'pass-rider2');
  perform app.auth_user_create(pg_temp.did('staff'), 'ph_staff', 'pass-staff');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active)
  values
    (pg_temp.did('owner'), 'ph_owner', 'Olga', 'Owner', '09170000101', '2024-01-01', true),
    (pg_temp.did('rider1'), 'ph_rider1', 'Rico', 'Rider', '09170000102', '2024-01-01', true),
    (pg_temp.did('rider2'), 'ph_rider2', 'Ramon', 'Other', '09170000103', '2024-01-01', true),
    (pg_temp.did('staff'), 'ph_staff', 'Sonia', 'Staff', '09170000104', '2024-01-01', true);

  insert into public.employee_roles (employee_id, role)
  values
    (pg_temp.did('owner'), 'owner'),
    (pg_temp.did('rider1'), 'rider'),
    (pg_temp.did('rider2'), 'rider'),
    (pg_temp.did('staff'), 'cashier');

  insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, rest_weekday, pto_days_override, effective_from)
  values
    (pg_temp.did('plan_staff'), pg_temp.did('staff'), 'monthly', 'per_period', 1500000, 0, 5, '2024-01-01'),
    (pg_temp.did('plan_rider1'), pg_temp.did('rider1'), 'weekly', 'per_day', 60000, 0, 5, '2024-01-01');

  insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit)
  values
    (pg_temp.did('cust1'), 'PH', 'Customer One', '09170000201', '1 Test St', true, 1000000),
    (pg_temp.did('cust2'), 'PH', 'Customer Two', '09170000202', '2 Test St', true, 1000000);

  insert into public.products (id, name, kind, container_type, active)
  values
    (pg_temp.did('prod_round'), 'PH Round', 'refill', 'round', true),
    (pg_temp.did('prod_misc'), 'PH Misc', 'other', null, true);

  insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
  values
    (pg_temp.did('ds_1'), pg_temp.did('owner'), '2026-09-01T00:00:00.000Z', 10000);

  insert into public.trips (id, rider_id, created_by, status, loaded_at)
  values
    (pg_temp.did('trip_r1_d1a'), pg_temp.did('rider1'), pg_temp.did('owner'), 'reconciled', '2026-09-01T01:00:00.000Z'),
    (pg_temp.did('trip_r1_d1b'), pg_temp.did('rider1'), pg_temp.did('owner'), 'reconciled', '2026-09-01T05:00:00.000Z'),
    (pg_temp.did('trip_r1_d2_utc'), pg_temp.did('rider1'), pg_temp.did('owner'), 'reconciled', '2026-09-01T16:30:00.000Z'),
    (pg_temp.did('trip_r1_open'), pg_temp.did('rider1'), pg_temp.did('owner'), 'open', '2026-09-03T01:00:00.000Z'),
    (pg_temp.did('trip_r1_after'), pg_temp.did('rider1'), pg_temp.did('owner'), 'reconciled', '2026-09-10T01:00:00.000Z'),
    (pg_temp.did('trip_r2'), pg_temp.did('rider2'), pg_temp.did('owner'), 'reconciled', '2026-09-02T01:00:00.000Z');

  insert into public.deliveries (id, trip_id, customer_id, payment_type, amount, created_at, voided_at)
  values
    (pg_temp.did('del_1'), pg_temp.did('trip_r1_d1a'), pg_temp.did('cust1'), 'credit', 10000, '2026-09-01T02:00:00.000Z', null),
    (pg_temp.did('del_2'), pg_temp.did('trip_r1_d1b'), pg_temp.did('cust1'), 'credit', 20000, '2026-09-01T06:00:00.000Z', null),
    (pg_temp.did('del_cash'), pg_temp.did('trip_r1_d2_utc'), pg_temp.did('cust1'), 'cash', 5000, '2026-09-02T01:00:00.000Z', null),
    (pg_temp.did('del_void'), pg_temp.did('trip_r1_d1a'), pg_temp.did('cust1'), 'credit', 99000, '2026-09-01T03:00:00.000Z', '2026-09-01T04:00:00.000Z'),
    (pg_temp.did('del_after'), pg_temp.did('trip_r1_after'), pg_temp.did('cust1'), 'credit', 15000, '2026-09-10T02:00:00.000Z', null),
    (pg_temp.did('del_r2'), pg_temp.did('trip_r2'), pg_temp.did('cust2'), 'credit', 8000, '2026-09-02T02:00:00.000Z', null);

  insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
  values
    (pg_temp.did('del_1'), pg_temp.did('prod_round'), 4, 2500),
    (pg_temp.did('del_1'), pg_temp.did('prod_misc'), 9, 0),
    (pg_temp.did('del_2'), pg_temp.did('prod_round'), 8, 2500),
    (pg_temp.did('del_cash'), pg_temp.did('prod_round'), 2, 2500),
    (pg_temp.did('del_void'), pg_temp.did('prod_round'), 50, 1980);

  insert into public.walk_in_sales (id, drawer_session_id, customer_id, payment_type, amount, created_at)
  values
    (pg_temp.did('wis_credit'), pg_temp.did('ds_1'), pg_temp.did('cust1'), 'credit', 7000, '2026-09-01T01:00:00.000Z');

  insert into public.payments (id, customer_id, amount, collected_by, source, drawer_session_id, method, created_at)
  values
    (pg_temp.did('pay_1'), pg_temp.did('cust1'), 19000, pg_temp.did('owner'), 'drawer', pg_temp.did('ds_1'), 'cash', '2026-09-03T02:00:00.000Z'),
    (pg_temp.did('pay_after'), pg_temp.did('cust1'), 18000, pg_temp.did('owner'), 'drawer', pg_temp.did('ds_1'), 'cash', '2026-09-08T02:00:00.000Z');

  insert into public.pay_runs (id, frequency, period_start, period_end, status, finalized_by, finalized_at)
  values
    (pg_temp.did('run_prev_fin'), 'weekly', '2026-08-24', '2026-08-30', 'finalized', pg_temp.did('owner'), '2026-08-31T01:00:00.000Z'),
    (pg_temp.did('run_prev_old'), 'weekly', '2026-08-17', '2026-08-23', 'finalized', pg_temp.did('owner'), '2026-08-24T01:00:00.000Z'),
    (pg_temp.did('run_cur'), 'weekly', '2026-09-01', '2026-09-07', 'draft', null, null),
    (pg_temp.did('run_other_draft'), 'monthly', '2026-09-01', '2026-09-30', 'draft', null, null);

  insert into public.pay_lines (run_id, employee_id, days_worked, delivered, base, incentive, adjustments, deductions, net, credit_held, credit_recovered, carried_over)
  values
    (pg_temp.did('run_prev_old'), pg_temp.did('rider1'), 5, 10, 300000, 0, 0, '[]'::jsonb, 300000, 5000, 0, 9999),
    (pg_temp.did('run_prev_fin'), pg_temp.did('rider1'), 5, 10, 300000, 0, 0, '[]'::jsonb, 300000, 10000, 3000, 4500),
    (pg_temp.did('run_other_draft'), pg_temp.did('rider1'), 5, 10, 300000, 0, 0, '[]'::jsonb, 300000, 50000, 0, 7777);

  insert into public.pay_line_adjustments (id, run_id, employee_id, amount, reason, created_by, created_at, updated_at)
  values
    (pg_temp.did('adj_1'), pg_temp.did('run_cur'), pg_temp.did('rider1'), 5000, 'Fuel bonus', pg_temp.did('owner'), '2026-09-05T04:00:00.000Z', '2026-09-05T04:00:00.000Z');

  insert into public.loans (id, employee_id, type, principal, rate_pct, status, released_at)
  values
    (pg_temp.did('adv_1'), pg_temp.did('rider1'), 'advance', 10000, 0, 'released', '2026-09-01T01:00:00.000Z'),
    (pg_temp.did('loan_1'), pg_temp.did('rider1'), 'loan', 20000, 5, 'released', '2026-09-01T01:00:00.000Z'),
    (pg_temp.did('loan_req'), pg_temp.did('rider1'), 'loan', 5000, 0, 'requested', null);

  insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid)
  values
    (pg_temp.did('adv_1'), 1, '2026-09-05', 10000, 0, false),
    (pg_temp.did('loan_1'), 1, '2026-08-25', 10000, 500, true),
    (pg_temp.did('loan_1'), 2, '2026-09-06', 10000, 500, false),
    (pg_temp.did('loan_1'), 3, '2026-09-20', 10000, 500, false),
    (pg_temp.did('loan_req'), 1, '2026-09-05', 5000, 0, false);

  insert into public.shortages (id, employee_id, source, ref_id, cash, containers, excluded_run_id, deducted_run_id, dismissed_at, created_at)
  values
    (pg_temp.did('sh_trip'), pg_temp.did('rider1'), 'trip', pg_temp.did('trip_r1_d1a'), 2500, 0, null, null, null, '2026-09-05T10:00:00.000Z'),
    (pg_temp.did('sh_drawer'), pg_temp.did('rider1'), 'drawer', pg_temp.did('trip_r1_d1b'), 0, 2, null, null, null, '2026-09-05T17:00:00.000Z'),
    (pg_temp.did('sh_excl'), pg_temp.did('rider1'), 'trip', pg_temp.did('trip_r1_d2_utc'), 1000, 0, pg_temp.did('run_cur'), null, null, '2026-09-05T11:00:00.000Z'),
    (pg_temp.did('sh_ded'), pg_temp.did('rider1'), 'trip', pg_temp.did('trip_r1_open'), 1000, 0, null, pg_temp.did('run_prev_fin'), null, '2026-09-05T12:00:00.000Z'),
    (pg_temp.did('sh_dis'), pg_temp.did('rider1'), 'trip', pg_temp.did('trip_r1_after'), 1000, 0, null, null, '2026-09-06T01:00:00.000Z', '2026-09-05T13:00:00.000Z');

  insert into public.absences (id, employee_id, "from", "to", created_by)
  values
    (pg_temp.did('abs_prior'), pg_temp.did('staff'), '2026-03-02', '2026-03-04', pg_temp.did('owner')),
    (pg_temp.did('abs_in'), pg_temp.did('staff'), '2026-09-04', '2026-09-08', pg_temp.did('owner')),
    (pg_temp.did('abs_cross'), pg_temp.did('rider1'), '2025-12-30', '2026-01-03', pg_temp.did('owner'));
end;
$$;

select is(
  app.manila_day_month('2026-09-05T10:00:00.000Z'::timestamptz),
  '5 Sept',
  'manila_day_month formats September as Sept (en-GB)'
);

select is(
  app.manila_day_month('2026-09-05T17:00:00.000Z'::timestamptz),
  '6 Sept',
  'manila_day_month rolls UTC evening to next Manila day'
);

select is(
  app.manila_day_month('2026-01-03T02:00:00.000Z'::timestamptz),
  '3 Jan',
  'manila_day_month omits leading zero on single-digit day'
);

select is(
  (select employee_name from app.pay_adjustments_v where id = pg_temp.did('adj_1')),
  'Rico Rider',
  'pay_adjustments_v joins employee full name'
);

select is(
  (select created_by_name from app.pay_adjustments_v where id = pg_temp.did('adj_1')),
  'Olga Owner',
  'pay_adjustments_v joins creator full name'
);

select is(
  (select app.to_pay_adjustment(v) ->> 'createdAt' from app.pay_adjustments_v v where v.id = pg_temp.did('adj_1')),
  '2026-09-05T04:00:00.000Z',
  'to_pay_adjustment formats createdAt in ISO UTC Z'
);

select is(
  (select app.to_pay_adjustment(v) ->> 'createdById' from app.pay_adjustments_v v where v.id = pg_temp.did('adj_1')),
  pg_temp.did('owner')::text,
  'to_pay_adjustment camel-cases createdById'
);

select is(
  app.rider_outstanding(pg_temp.did('rider1'), '2026-09-07T15:59:59.999Z'::timestamptz),
  18000::bigint,
  'rider_outstanding applies FIFO across walk-in (7000) + del1 (10000) + del2 (20000) minus payment 19000 -> 18000 unpaid'
);

select is(
  app.rider_outstanding(pg_temp.did('rider1'), '2026-09-02T15:59:59.999Z'::timestamptz),
  30000::bigint,
  'rider_outstanding before payment returns full 30000 delivery credit'
);

select is(
  app.rider_outstanding(pg_temp.did('rider1'), '2026-09-10T15:59:59.999Z'::timestamptz),
  15000::bigint,
  'rider_outstanding after full settlement of old deliveries plus new 15000 delivery returns 15000'
);

select is(
  app.rider_outstanding(pg_temp.did('rider2'), '2026-09-07T15:59:59.999Z'::timestamptz),
  8000::bigint,
  'rider_outstanding isolates per rider'
);

select is(
  app.rider_outstanding(pg_temp.did('staff'), '2026-09-07T15:59:59.999Z'::timestamptz),
  0::bigint,
  'rider_outstanding returns 0 for employee with no deliveries'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('day', d.day::text, 'delivered', d.delivered) order by d.day)
    from app.rider_trip_days(pg_temp.did('rider1'), '2026-09-01'::date, '2026-09-07'::date) d
  ),
  '[{"day":"2026-09-01","delivered":12},{"day":"2026-09-02","delivered":2}]'::jsonb,
  'rider_trip_days merges same-day reconciled trips (4+8=12), buckets 16:30Z to Sep 2 (2), ignores misc, voided, open, out-of-range'
);

select is(
  (select count(*) from app.rider_trip_days(pg_temp.did('staff'), '2026-09-01'::date, '2026-09-07'::date)),
  0::bigint,
  'rider_trip_days returns empty set when rider has no reconciled trips'
);

select is(
  (select rc.delta from app.rider_credit(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date) rc),
  6000::bigint,
  'rider_credit delta = outstanding(18000) - finalized applied((5000-0)+(10000-3000)=12000) = 6000 (ignores draft)'
);

select is(
  (select rc.given from app.rider_credit(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date) rc),
  30000::bigint,
  'rider_credit given sums non-voided credit deliveries in period (10000+20000=30000)'
);

select is(
  (select rc.delta from app.rider_credit(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-08'::date, '2026-09-09'::date) rc),
  (-12000)::bigint,
  'rider_credit returns negative delta (-12000) when prior credit is fully paid back'
);

select is(
  (select rc.given from app.rider_credit(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-08'::date, '2026-09-09'::date) rc),
  0::bigint,
  'rider_credit given is 0 when no new credit deliveries occurred in period'
);

select is(
  (
    select jsonb_build_object('paid', l.paid, 'unpaid', l.unpaid)
    from app.leave_days(
      pg_temp.did('staff'),
      '2026-09-01'::date,
      '2026-09-15'::date,
      array(select p from app.list_pay_plans(pg_temp.did('staff')) p)
    ) l
  ),
  '{"paid":2,"unpaid":2}'::jsonb,
  'leave_days: allowance 5, prior 3 days, in-period Sep 4-8 skips Sun Sep 6 -> 4 working days => 2 paid, 2 unpaid'
);

select is(
  (
    select jsonb_build_object('paid', l.paid, 'unpaid', l.unpaid)
    from app.leave_days(
      pg_temp.did('rider1'),
      '2025-12-29'::date,
      '2026-01-04'::date,
      array(select p from app.list_pay_plans(pg_temp.did('rider1')) p)
    ) l
  ),
  '{"paid":5,"unpaid":0}'::jsonb,
  'leave_days splits across year boundary Dec 30-31 (2 in 2025) + Jan 1-3 (3 in 2026) -> 5 paid, 0 unpaid'
);

select is(
  (
    select jsonb_build_object('paid', l.paid, 'unpaid', l.unpaid)
    from app.leave_days(
      pg_temp.did('rider2'),
      '2026-09-01'::date,
      '2026-09-15'::date,
      array(select p from app.list_pay_plans(pg_temp.did('rider2')) p)
    ) l
  ),
  '{"paid":0,"unpaid":0}'::jsonb,
  'leave_days returns 0 paid, 0 unpaid when employee has no absences'
);

select is(
  jsonb_array_length(app.debts_due(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date)),
  5,
  'debts_due returns carry_over + advance + loan + 2 deductible shortages (5 items total)'
);

select is(
  app.debts_due(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date) -> 0,
  '{"kind":"carry_over","amount":4500,"refId":null,"note":"From previous run"}'::jsonb,
  'debts_due item 0 is carry_over from latest finalized run before period_start'
);

select is(
  app.debts_due(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date) -> 1,
  jsonb_build_object('kind', 'advance', 'amount', 10000, 'refId', pg_temp.did('adv_1')::text, 'note', 'Advance'),
  'debts_due item 1 is released unpaid advance installment due on or before period_end'
);

select is(
  app.debts_due(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date) -> 2,
  jsonb_build_object('kind', 'loan', 'amount', 10500, 'refId', pg_temp.did('loan_1')::text, 'note', 'Installment 2 of 3'),
  'debts_due item 2 is loan installment 2 of 3 (principal 10000 + interest 500)'
);

select is(
  app.debts_due(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date) -> 3,
  jsonb_build_object('kind', 'shortage', 'amount', 2500, 'refId', pg_temp.did('sh_trip')::text, 'note', 'Trip · 5 Sept'),
  'debts_due item 3 is trip shortage formatted with en-GB Sept'
);

select is(
  app.debts_due(pg_temp.did('rider1'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date) -> 4,
  jsonb_build_object('kind', 'shortage', 'amount', 0, 'refId', pg_temp.did('sh_drawer')::text, 'note', 'Drawer · 6 Sept'),
  'debts_due item 4 includes zero-cash container shortage with Manila rolled date'
);

select is(
  app.debts_due(pg_temp.did('staff'), pg_temp.did('run_cur'), '2026-09-01'::date, '2026-09-07'::date),
  '[]'::jsonb,
  'debts_due returns empty array when employee has no carry_over, installments, or shortages'
);

select ok(
  not has_function_privilege('authenticated', 'app.rider_outstanding(uuid, timestamptz)', 'execute'),
  'app.rider_outstanding is not executable by authenticated'
);

select ok(
  not has_function_privilege('authenticated', 'app.rider_trip_days(uuid, date, date)', 'execute'),
  'app.rider_trip_days is not executable by authenticated'
);

select ok(
  not has_function_privilege('authenticated', 'app.rider_credit(uuid, uuid, date, date)', 'execute'),
  'app.rider_credit is not executable by authenticated'
);

select ok(
  not has_function_privilege('authenticated', 'app.leave_days(uuid, date, date, app.pay_plan_v[])', 'execute'),
  'app.leave_days is not executable by authenticated'
);

select ok(
  not has_function_privilege('authenticated', 'app.debts_due(uuid, uuid, date, date)', 'execute'),
  'app.debts_due is not executable by authenticated'
);

select ok(
  not has_function_privilege('authenticated', 'app.to_pay_adjustment(app.pay_adjustments_v)', 'execute'),
  'app.to_pay_adjustment is not executable by authenticated'
);

select ok(
  not has_function_privilege('authenticated', 'app.manila_day_month(timestamptz)', 'execute'),
  'app.manila_day_month is not executable by authenticated'
);

select ok(
  not has_function_privilege('anon', 'app.debts_due(uuid, uuid, date, date)', 'execute'),
  'app.debts_due is not executable by anon'
);

select * from finish();
rollback;
