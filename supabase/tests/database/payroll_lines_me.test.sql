begin;
create extension if not exists pgtap with schema extensions;

select plan(41);

create temp table pl_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into pl_ids (label) values (did.label) on conflict do nothing;
  select i.id from pl_ids i where i.label = did.label;
$$;

create function pg_temp.rpc(persona text, workspace text, statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_state text;
  error_message text;
  error_detail text;
begin
  if persona = 'anon' then
    perform pg_temp.as_anon();
  elsif persona = 'postgres' then
    perform pg_temp.as_postgres();
  else
    perform pg_temp.as_employee(pg_temp.did(persona), workspace);
  end if;

  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then jsonb_strip_nulls(jsonb_build_object(
          'error', error_message::jsonb ->> 'code',
          'status', (error_detail::jsonb ->> 'status')::int,
          'message', error_message::jsonb ->> 'message',
          'details', (error_message::jsonb ->> 'details')::jsonb
        ))
        else jsonb_build_object('error', error_state)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.err(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

do $$
begin
  perform set_config('wrs.now', '2025-06-20T04:00:00.000Z', true);

  perform app.auth_user_create(pg_temp.did('owner'), 'pl_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('rider'), 'pl_rider', 'pass-rider');
  perform app.auth_user_create(pg_temp.did('rider_pb'), 'pl_rider_pb', 'pass-rider-pb');
  perform app.auth_user_create(pg_temp.did('staff'), 'pl_staff', 'pass-staff');
  perform app.auth_user_create(pg_temp.did('noplan'), 'pl_noplan', 'pass-noplan');
  perform app.auth_user_create(pg_temp.did('inactive'), 'pl_inactive', 'pass-inactive');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active, role_id)
  values
    (pg_temp.did('owner'), 'pl_owner', 'Olga', 'Owner', '09170001001', '2019-01-01', true, pg_temp.builtin_role_id('owner')),
    (pg_temp.did('rider'), 'pl_rider', 'Rico', 'Alvarez', '09170001002', '2019-01-01', true, pg_temp.builtin_role_id('rider')),
    (pg_temp.did('rider_pb'), 'pl_rider_pb', 'Ramon', 'Bautista', '09170001003', '2019-01-01', true, pg_temp.builtin_role_id('rider')),
    (pg_temp.did('staff'), 'pl_staff', 'Sonia', 'Cruz', '09170001004', '2019-01-01', true, pg_temp.builtin_role_id('cashier')),
    (pg_temp.did('noplan'), 'pl_noplan', 'Nora', 'Noplan', '09170001005', '2019-01-01', true, pg_temp.builtin_role_id('cashier')),
    (pg_temp.did('inactive'), 'pl_inactive', 'Ivan', 'Inactive', '09170001006', '2019-01-01', false, pg_temp.builtin_role_id('cashier'));

  perform pg_temp.give_roles(pg_temp.did('owner'), 'owner', 'cashier');

  insert into public.pay_plans (
    id, employee_id, frequency, rate_basis, base_rate, rest_weekday, pto_days_override,
    quota, incentive_per_container, deduction_cap_pct, effective_from
  )
  values
    (pg_temp.did('plan_rider'), pg_temp.did('rider'), 'weekly', 'per_day', 50000, 0, 1, 20, 500, 50, '2019-01-01'),
    (pg_temp.did('plan_rider_pb'), pg_temp.did('rider_pb'), 'weekly', 'per_day', 50000, 0, 5, 20, 500, 50, '2019-01-01'),
    (pg_temp.did('plan_staff'), pg_temp.did('staff'), 'weekly', 'per_period', 600000, 0, 1, null, null, 25, '2019-01-01');

  insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit)
  values
    (pg_temp.did('cust1'), 'PL', 'Customer One', '09170001101', '1 PL St', true, 1000000),
    (pg_temp.did('cust2'), 'PL', 'Customer Two', '09170001102', '2 PL St', true, 1000000);

  insert into public.products (id, name, kind, container_type, active)
  values
    (pg_temp.did('prod_round'), 'PL Round', 'refill', 'round', true);

  insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
  values
    (pg_temp.did('ds1'), pg_temp.did('owner'), '2025-06-02T00:00:00.000Z', 10000);

  insert into public.pay_runs (id, frequency, period_start, period_end, status, finalized_by, finalized_at)
  values
    (pg_temp.did('run_draft'), 'weekly', '2025-06-02', '2025-06-08', 'draft', null, null),
    (pg_temp.did('run_final_old'), 'weekly', '2025-05-19', '2025-05-25', 'finalized', pg_temp.did('owner'), '2025-05-26T02:00:00.000Z'),
    (pg_temp.did('run_final_new'), 'weekly', '2025-05-26', '2025-06-01', 'finalized', pg_temp.did('owner'), '2025-06-02T02:00:00.000Z');

  insert into public.trips (id, rider_id, created_by, status, loaded_at)
  values
    (pg_temp.did('trip_r1_d1'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2025-06-02T01:00:00.000Z'),
    (pg_temp.did('trip_r1_d2'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2025-06-03T01:00:00.000Z'),
    (pg_temp.did('trip_r2_prev'), pg_temp.did('rider_pb'), pg_temp.did('owner'), 'reconciled', '2025-05-27T01:00:00.000Z'),
    (pg_temp.did('trip_r2_d1'), pg_temp.did('rider_pb'), pg_temp.did('owner'), 'reconciled', '2025-06-02T01:00:00.000Z');

  insert into public.deliveries (id, trip_id, customer_id, payment_type, amount, created_at)
  values
    (pg_temp.did('del_r1_d1'), pg_temp.did('trip_r1_d1'), pg_temp.did('cust1'), 'credit', 20000, '2025-06-02T02:00:00.000Z'),
    (pg_temp.did('del_r1_d2'), pg_temp.did('trip_r1_d2'), pg_temp.did('cust1'), 'cash', 5000, '2025-06-03T02:00:00.000Z'),
    (pg_temp.did('del_r2_prev'), pg_temp.did('trip_r2_prev'), pg_temp.did('cust2'), 'credit', 30000, '2025-05-27T02:00:00.000Z'),
    (pg_temp.did('del_r2_d1'), pg_temp.did('trip_r2_d1'), pg_temp.did('cust2'), 'cash', 5000, '2025-06-02T02:00:00.000Z');

  insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
  values
    (pg_temp.did('del_r1_d1'), pg_temp.did('prod_round'), 25, 800),
    (pg_temp.did('del_r1_d2'), pg_temp.did('prod_round'), 10, 500),
    (pg_temp.did('del_r2_prev'), pg_temp.did('prod_round'), 10, 3000),
    (pg_temp.did('del_r2_d1'), pg_temp.did('prod_round'), 10, 500);

  insert into public.payments (id, customer_id, amount, collected_by, source, drawer_session_id, method, created_at)
  values
    (pg_temp.did('pay_r2'), pg_temp.did('cust2'), 15000, pg_temp.did('owner'), 'drawer', pg_temp.did('ds1'), 'cash', '2025-06-04T02:00:00.000Z');

  insert into public.absences (id, employee_id, "from", "to", created_by)
  values
    (pg_temp.did('abs_rider'), pg_temp.did('rider'), '2025-06-04', '2025-06-04', pg_temp.did('owner')),
    (pg_temp.did('abs_staff'), pg_temp.did('staff'), '2025-06-02', '2025-06-04', pg_temp.did('owner'));

  insert into public.shortages (id, employee_id, source, ref_id, cash, containers, created_at)
  values
    (pg_temp.did('sh_rider'), pg_temp.did('rider'), 'trip', pg_temp.did('trip_r1_d1'), 70000, 0, '2025-06-02T05:00:00.000Z');

  insert into public.pay_line_adjustments (id, run_id, employee_id, amount, reason, created_by, created_at)
  values
    (pg_temp.did('adj_1'), pg_temp.did('run_draft'), pg_temp.did('rider'), 2500, 'Fuel bonus', pg_temp.did('owner'), '2025-06-05T01:00:00.000Z'),
    (pg_temp.did('adj_f1'), pg_temp.did('run_final_new'), pg_temp.did('rider'), 1500, 'Bonus', pg_temp.did('owner'), '2025-06-01T01:00:00.000Z');

  insert into public.pay_lines (
    run_id, employee_id, days_worked, delivered, base, incentive, adjustments, deductions,
    net, days_worked_override, paid_leave_days, unpaid_leave_days, credit_held, credit_recovered, carried_over
  )
  values
    (
      pg_temp.did('run_draft'), pg_temp.did('rider'), 4, 35, 250000, 2500, 2500, '[]'::jsonb,
      255000, 4, 1, 0, 0, 0, 0
    ),
    (
      pg_temp.did('run_final_old'), pg_temp.did('rider'), 5, 100, 250000, 0, 0, '[]'::jsonb,
      250000, null, 0, 0, 0, 0, 0
    ),
    (
      pg_temp.did('run_final_new'), pg_temp.did('rider'), 5, 110, 250000, 5000, 1500,
      jsonb_build_array(jsonb_build_object('kind', 'shortage', 'amount', 10000, 'refId', pg_temp.did('sh_rider'))),
      251500, null, 0, 0, 0, 0, 0
    ),
    (
      pg_temp.did('run_final_new'), pg_temp.did('staff'), 6, 0, 600000, 0, 0, '[]'::jsonb,
      600000, null, 0, 0, 0, 0, 0
    ),
    (
      pg_temp.did('run_final_new'), pg_temp.did('rider_pb'), 5, 50, 250000, 0, 0, '[]'::jsonb,
      250000, null, 0, 0, 30000, 0, 0
    );

  insert into public.loans (id, employee_id, type, principal, rate_pct, status, approved_by, released_at, created_at)
  values
    (pg_temp.did('loan_rider'), pg_temp.did('rider'), 'advance', 100000, 0, 'released', pg_temp.did('owner'), '2025-05-01T02:00:00.000Z', '2025-05-01T01:00:00.000Z');

  insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid, pay_run_id)
  values
    (pg_temp.did('loan_rider'), 1, '2025-06-30', 50000, 0, false, null),
    (pg_temp.did('loan_rider'), 2, '2025-07-30', 50000, 0, false, null);
end;
$$;

select is(
  pg_temp.rpc('postgres', null, format('select app.compute_pay_line(%L, %L, %L, %L)', pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('noplan'))),
  pg_temp.err(422, 'reference.not_found', 'The employee has no pay plan for this period.', '{"field":"employeeId"}'::jsonb),
  'compute_pay_line rejects employee without active pay plan'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'daysWorked',
  '2',
  'compute_pay_line explicit null override falls back to rider trip day prefill'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'delivered',
  '35',
  'compute_pay_line sums rider delivered quantity'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'base',
  '150000',
  'compute_pay_line per_day base multiplies rate by daysWorked plus paidLeaveDays'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'incentive',
  '2500',
  'compute_pay_line calculates rider incentive above daily quota'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'gross',
  '155000',
  'compute_pay_line gross equals base + incentive + adjustments'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'deductionsTotal',
  '77500',
  'compute_pay_line caps total deductions at plan deduction_cap_pct'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) -> 'deductions',
  jsonb_build_array(
    jsonb_build_object('kind', 'shortage', 'amount', 70000, 'refId', pg_temp.did('sh_rider'), 'note', 'Trip · 2 Jun'),
    jsonb_build_object('kind', 'credit', 'amount', 7500, 'refId', null, 'note', 'Unpaid rider credit')
  ),
  'compute_pay_line applies debts before rider credit up to cap'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'creditHeld',
  '7500',
  'compute_pay_line sets creditHeld to recovered plus deducted credit'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'carriedOver',
  '0',
  'compute_pay_line does not include unpaid credit delta in carriedOver'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), null, true)) ->> 'net',
  '77500',
  'compute_pay_line net equals gross minus deductionsTotal plus creditPayback'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'))) ->> 'daysWorked',
  '4',
  'compute_pay_line uses stored days_worked_override when has_override is false'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider'), 6, true)) ->> 'daysWorked',
  '6',
  'compute_pay_line applies explicit days_worked_override when has_override is true'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider_pb'))) ->> 'creditPayback',
  '15000',
  'compute_pay_line computes creditPayback when prior rider credit is collected'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider_pb'))) ->> 'net',
  '65000',
  'compute_pay_line adds creditPayback to net pay'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('rider_pb'))) ->> 'creditHeld',
  '0',
  'compute_pay_line nets creditRecovered and negative creditApplied to 0 creditHeld'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('staff'))) ->> 'daysWorked',
  '3',
  'compute_pay_line non-rider prefill subtracts paid and unpaid leave from working days'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('staff'))) ->> 'base',
  '600000',
  'compute_pay_line per_period uses full base_rate'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('staff'))) -> 'deductions',
  jsonb_build_array(
    jsonb_build_object('kind', 'unpaid_leave', 'amount', 150000, 'refId', null, 'note', '2 days over PTO')
  ),
  'compute_pay_line caps unpaid_leave deduction and formats plural note'
);

select is(
  (app.compute_pay_line(pg_temp.did('run_draft'), '2025-06-02', '2025-06-08', pg_temp.did('staff'))) ->> 'carriedOver',
  '50000',
  'compute_pay_line carries over unpaid portion of unpaid_leave'
);

select is(
  jsonb_array_length(app.stored_pay_lines(pg_temp.did('run_final_new'))),
  3,
  'stored_pay_lines returns all lines for run'
);

select is(
  array(
    select elem ->> 'employeeName'
    from jsonb_array_elements(app.stored_pay_lines(pg_temp.did('run_final_new'))) as elem
  ),
  array['Rico Alvarez', 'Ramon Bautista', 'Sonia Cruz'],
  'stored_pay_lines sorts by last_name then first_name'
);

select is(
  (app.stored_pay_lines(pg_temp.did('run_final_new'), pg_temp.did('rider')) -> 0) ->> 'creditPayback',
  '5000',
  'stored_pay_lines derives creditPayback from net - (gross - deductionsTotal)'
);

select is(
  ((app.stored_pay_lines(pg_temp.did('run_final_new'), pg_temp.did('rider')) -> 0) -> 'deductions' -> 0) ? 'note',
  true,
  'stored_pay_lines normalizes missing deduction note key to null'
);

select is(
  jsonb_array_length((app.stored_pay_lines(pg_temp.did('run_final_new'), pg_temp.did('rider')) -> 0) -> 'adjustments'),
  1,
  'stored_pay_lines includes adjustments for employee'
);

select is(
  pg_temp.rpc('anon', null, 'select api.get_me()'),
  jsonb_build_object('error', '42501'),
  'api.get_me denies anon'
);

select is(
  pg_temp.rpc('postgres', null, 'select app.get_me()'),
  pg_temp.err(401, 'unauthorized', 'Your session has expired. Log in again.'),
  'app.get_me returns 401 when auth.uid() is null'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.get_me()') - 'permissions',
  jsonb_build_object(
    'id', pg_temp.did('owner'),
    'username', 'pl_owner',
    'firstName', 'Olga',
    'lastName', 'Owner',
    'phone', '09170001001',
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('owner'), 'name', 'Owner'),
    'workspaces', jsonb_build_array('owner', 'cashier')
  ),
  'api.get_me returns employee profile with role and workspaces'
);

select is(
  pg_temp.rpc('inactive', 'cashier', 'select api.get_me()'),
  pg_temp.err(403, 'auth.inactive', 'This account is inactive.'),
  'api.get_me rejects inactive account'
);

select is(
  jsonb_array_length(pg_temp.rpc('rider', 'rider', 'select api.get_me_summary()') -> 'payslips'),
  2,
  'api.get_me_summary lists only finalized payslips for caller'
);

select is(
  (pg_temp.rpc('rider', 'rider', 'select api.get_me_summary()') -> 'payslips' -> 0) ->> 'runId',
  pg_temp.did('run_final_new')::text,
  'api.get_me_summary orders payslips by periodEnd desc'
);

select is(
  pg_temp.rpc('rider', 'rider', 'select api.get_me_summary()') -> 'loans' -> 0 -> 'nextInstallment' ->> 'seq',
  '1',
  'api.get_me_summary includes caller loans with nextInstallment'
);

select is(
  (pg_temp.rpc('rider', 'rider', 'select api.get_me_summary()') -> 'pto') ->> 'allowance',
  '1',
  'api.get_me_summary includes current year PTO balance'
);

select is(
  pg_temp.rpc('rider', 'rider', 'select api.get_my_payslip(null)'),
  pg_temp.err(400, 'validation', 'Some fields are invalid.', '{"field":"runId"}'::jsonb),
  'api.get_my_payslip validates null run_id'
);

select is(
  pg_temp.rpc('rider', 'rider', format('select api.get_my_payslip(%L)', gen_random_uuid())),
  pg_temp.err(404, 'not_found', 'Pay run not found.'),
  'api.get_my_payslip returns 404 for unknown run'
);

select is(
  pg_temp.rpc('rider', 'rider', format('select api.get_my_payslip(%L)', pg_temp.did('run_draft'))),
  pg_temp.err(404, 'payroll.run_not_finalized', 'The payslip is available once the run is finalized.'),
  'api.get_my_payslip rejects unfinalized run'
);

select is(
  pg_temp.rpc('noplan', 'cashier', format('select api.get_my_payslip(%L)', pg_temp.did('run_final_new'))),
  pg_temp.err(404, 'not_found', 'Payslip not found.'),
  'api.get_my_payslip returns 404 when caller has no line in finalized run'
);

select is(
  pg_temp.rpc('rider', 'rider', format('select api.get_my_payslip(%L)', pg_temp.did('run_final_new'))) ->> 'periodStart',
  '2025-05-26',
  'api.get_my_payslip merges run metadata into stored pay line'
);

select is(
  pg_temp.rpc('rider', 'rider', format('select api.get_my_payslip(%L)', pg_temp.did('run_final_new'))) ->> 'finalizedAt',
  '2025-06-02T02:00:00.000Z',
  'api.get_my_payslip formats finalizedAt as ISO string'
);

select is(
  has_function_privilege('authenticated', 'app.compute_pay_line(uuid, date, date, uuid, integer, boolean)', 'execute'),
  false,
  'authenticated cannot execute app.compute_pay_line'
);

select is(
  has_function_privilege('authenticated', 'app.stored_pay_lines(uuid, uuid)', 'execute'),
  false,
  'authenticated cannot execute app.stored_pay_lines'
);

select * from finish();
rollback;
