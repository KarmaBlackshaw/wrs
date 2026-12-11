begin;
create extension if not exists pgtap with schema extensions;

select plan(45);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table pr_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into pr_ids (label) values (did.label) on conflict do nothing;
  select i.id from pr_ids i where i.label = did.label;
$$;

create function pg_temp.rpc(persona text, active_role text, statement text)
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
    perform pg_temp.as_employee(pg_temp.did(persona), active_role);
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

  perform app.auth_user_create(pg_temp.did('owner'), 'pr_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('cashier'), 'pr_cashier', 'pass-cashier');
  perform app.auth_user_create(pg_temp.did('rider'), 'pr_rider', 'pass-rider');
  perform app.auth_user_create(pg_temp.did('late_emp'), 'pr_late', 'pass-late');
  perform app.auth_user_create(pg_temp.did('other'), 'pr_other', 'pass-other');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active)
  values
    (pg_temp.did('owner'), 'pr_owner', 'Olga', 'Owner', '09170005001', '2019-01-01', true),
    (pg_temp.did('cashier'), 'pr_cashier', 'Cora', 'Cashier', '09170005002', '2019-01-01', true),
    (pg_temp.did('rider'), 'pr_rider', 'Rico', 'Alvarez', '09170005003', '2019-01-01', true),
    (pg_temp.did('late_emp'), 'pr_late', 'Lina', 'Bautista', '09170005004', '2019-01-01', true),
    (pg_temp.did('other'), 'pr_other', 'Otis', 'Other', '09170005005', '2019-01-01', true);

  insert into public.employee_roles (employee_id, role)
  values
    (pg_temp.did('owner'), 'owner'),
    (pg_temp.did('owner'), 'cashier'),
    (pg_temp.did('cashier'), 'cashier'),
    (pg_temp.did('rider'), 'rider'),
    (pg_temp.did('late_emp'), 'cashier'),
    (pg_temp.did('other'), 'cashier');

  insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, rest_weekday, pto_days_override, deduction_cap_pct, effective_from)
  values
    (pg_temp.did('plan_rider'), pg_temp.did('rider'), 'weekly', 'per_day', 50000, 0, 5, 50, '2019-01-01'),
    (pg_temp.did('plan_other'), pg_temp.did('other'), 'monthly', 'per_period', 1000000, 0, 5, 50, '2019-01-01');

  insert into public.trips (id, rider_id, created_by, status, loaded_at)
  values
    (pg_temp.did('trip1'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2025-06-02T01:00:00.000Z'),
    (pg_temp.did('trip2'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2025-06-03T01:00:00.000Z'),
    (pg_temp.did('trip3'), pg_temp.did('rider'), pg_temp.did('owner'), 'reconciled', '2025-06-04T01:00:00.000Z');

  insert into public.shortages (id, employee_id, source, ref_id, cash, containers, created_at)
  values
    (pg_temp.did('sh_excl'), pg_temp.did('rider'), 'trip', pg_temp.did('trip1'), 10000, 0, '2025-06-02T05:00:00.000Z'),
    (pg_temp.did('sh_dism'), pg_temp.did('rider'), 'trip', pg_temp.did('trip2'), 5000, 0, '2025-06-03T05:00:00.000Z'),
    (pg_temp.did('sh_ded'), pg_temp.did('rider'), 'trip', pg_temp.did('trip3'), 12000, 0, '2025-06-04T05:00:00.000Z');

  insert into public.loans (id, employee_id, type, principal, rate_pct, status, approved_by, released_at, created_at)
  values
    (pg_temp.did('loan_full'), pg_temp.did('rider'), 'advance', 20000, 0, 'released', pg_temp.did('owner'), '2025-05-01T02:00:00.000Z', '2025-05-01T01:00:00.000Z'),
    (pg_temp.did('loan_part'), pg_temp.did('rider'), 'loan', 40000, 0, 'released', pg_temp.did('owner'), '2025-05-01T02:00:00.000Z', '2025-05-01T01:00:00.000Z');

  insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid)
  values
    (pg_temp.did('loan_full'), 1, '2025-06-06', 20000, 0, false),
    (pg_temp.did('loan_part'), 1, '2025-06-07', 20000, 0, false),
    (pg_temp.did('loan_part'), 2, '2025-06-20', 20000, 0, false);
end;
$$;

select is(
  pg_temp.rpc('anon', null, 'select api.list_pay_runs()'),
  jsonb_build_object('error', '42501'),
  'api.list_pay_runs denies anon'
);

select is(
  pg_temp.rpc('cashier', 'cashier', 'select api.list_pay_runs()'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'api.list_pay_runs denies cashier'
);

select is(
  pg_temp.rpc('owner', 'cashier', 'select api.list_pay_runs()'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'api.list_pay_runs enforces activeRole owner'
);

select is(
  pg_temp.rpc('owner', 'rider', 'select api.list_pay_runs()'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'api.list_pay_runs rejects unheld activeRole'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.create_pay_run(''{"frequency":"invalid","periodStart":"2025-06-02","periodEnd":"2025-06-08"}''::jsonb)'),
  pg_temp.err(400, 'validation', 'Some fields are invalid.', '{"field":"frequency"}'::jsonb),
  'api.create_pay_run validates frequency enum'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.create_pay_run(''{"frequency":"weekly","periodStart":"2025-06-09","periodEnd":"2025-06-08"}''::jsonb)'),
  pg_temp.err(422, 'validation', 'The period must start on or before its end.', '{"field":"periodEnd"}'::jsonb),
  'api.create_pay_run rejects periodStart after periodEnd'
);

do $$
declare
  created jsonb;
begin
  created := pg_temp.rpc('owner', 'owner', 'select api.create_pay_run(''{"frequency":"weekly","periodStart":"2025-06-02","periodEnd":"2025-06-08"}''::jsonb)');
  insert into pr_ids (label, id) values ('run1', (created ->> 'id')::uuid) on conflict (label) do update set id = excluded.id;
end;
$$;

select is(
  pg_temp.rpc('owner', 'owner', format('select api.get_pay_run(%L)', pg_temp.did('run1'))) ->> 'status',
  'draft',
  'api.create_pay_run creates draft pay run'
);

select is(
  jsonb_array_length(pg_temp.rpc('owner', 'owner', format('select api.get_pay_run(%L)', pg_temp.did('run1'))) -> 'lines'),
  1,
  'api.create_pay_run includes only active employees with matching frequency'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.get_pay_run(%L)', pg_temp.did('run1'))) ->> 'grossTotal',
  '150000',
  'api.create_pay_run computes grossTotal for 3 trip days * 50000'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.get_pay_run(%L)', pg_temp.did('run1'))) ->> 'deductionsTotal',
  '67000',
  'api.create_pay_run sums shortages and due installments under cap'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.create_pay_run(''{"frequency":"weekly","periodStart":"2025-06-06","periodEnd":"2025-06-12"}''::jsonb)'),
  pg_temp.err(409, 'payroll.overlap', 'This period overlaps another pay run.', jsonb_build_object('runId', pg_temp.did('run1'))),
  'api.create_pay_run rejects overlapping period for same frequency'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.create_pay_run(''{"frequency":"weekly","periodStart":"2025-06-09","periodEnd":"2025-06-15"}''::jsonb)'),
  pg_temp.err(409, 'payroll.overlap', 'Finalize the open draft run first.', jsonb_build_object('runId', pg_temp.did('run1'))),
  'api.create_pay_run rejects second draft for same frequency'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.get_pay_run(%L)', gen_random_uuid())),
  pg_temp.err(404, 'not_found', 'Pay run not found.'),
  'api.get_pay_run returns 404 for unknown run'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.get_pay_run(null)'),
  pg_temp.err(400, 'validation', 'Some fields are invalid.', '{"field":"id"}'::jsonb),
  'api.get_pay_run validates null id'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_pay_line_days(%L, %L, ''{"daysWorked":-1}''::jsonb)', pg_temp.did('run1'), pg_temp.did('rider'))),
  pg_temp.err(400, 'validation', 'Some fields are invalid.', '{"field":"daysWorked"}'::jsonb),
  'api.update_pay_line_days rejects negative daysWorked'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_pay_line_days(%L, %L, ''{"daysWorked":4}''::jsonb)', pg_temp.did('run1'), pg_temp.did('other'))),
  pg_temp.err(422, 'reference.not_found', 'The employee has no line in this pay run.', '{"field":"employeeId"}'::jsonb),
  'api.update_pay_line_days rejects employee without line in run'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_pay_line_days(%L, %L, ''{"daysWorked":4}''::jsonb)', pg_temp.did('run1'), pg_temp.did('rider'))) ->> 'grossTotal',
  '200000',
  'api.update_pay_line_days overrides daysWorked and recomputes grossTotal to 200000'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.add_pay_adjustment(%L, %L::jsonb)', pg_temp.did('run1'), jsonb_build_object('employeeId', pg_temp.did('rider'), 'amount', 5000, 'reason', '   '))),
  pg_temp.err(400, 'validation', 'Some fields are invalid.', '{"field":"reason"}'::jsonb),
  'api.add_pay_adjustment rejects blank trimmed reason'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.add_pay_adjustment(%L, %L::jsonb)', pg_temp.did('run1'), jsonb_build_object('employeeId', pg_temp.did('rider'), 'amount', 5000, 'reason', 'Hazard pay'))) ->> 'grossTotal',
  '205000',
  'api.add_pay_adjustment adds adjustment and recomputes grossTotal'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.exclude_pay_run_shortage(%L, %L, ''{"reason":"Disputed"}''::jsonb)', pg_temp.did('run1'), gen_random_uuid())),
  pg_temp.err(409, 'shortage.not_in_run', 'This shortage is not a deduction in this pay run.'),
  'api.exclude_pay_run_shortage rejects shortage not in run'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.exclude_pay_run_shortage(%L, %L, ''{"reason":"Disputed"}''::jsonb)', pg_temp.did('run1'), pg_temp.did('sh_excl'))) ->> 'deductionsTotal',
  '57000',
  'api.exclude_pay_run_shortage removes excluded shortage from deductions'
);

select is(
  (select s.excluded_run_id from public.shortages s where s.id = pg_temp.did('sh_excl')),
  pg_temp.did('run1'),
  'api.exclude_pay_run_shortage persists excluded_run_id'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.dismiss_pay_run_shortage(%L, %L, ''{"reason":"Waived"}''::jsonb)', pg_temp.did('run1'), pg_temp.did('sh_dism'))) ->> 'deductionsTotal',
  '52000',
  'api.dismiss_pay_run_shortage removes dismissed shortage from deductions'
);

select is(
  (select s.dismissed_by from public.shortages s where s.id = pg_temp.did('sh_dism')),
  pg_temp.did('owner'),
  'api.dismiss_pay_run_shortage records dismissed_by'
);

do $$
begin
  insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, rest_weekday, pto_days_override, effective_from)
  values (pg_temp.did('plan_late'), pg_temp.did('late_emp'), 'weekly', 'per_period', 100000, 0, 5, '2019-01-01');
end;
$$;

select is(
  jsonb_array_length(pg_temp.rpc('owner', 'owner', format('select api.recompute_pay_run(%L)', pg_temp.did('run1'))) -> 'lines'),
  2,
  'api.recompute_pay_run adds newly eligible employees'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.finalize_pay_run(%L)', pg_temp.did('run1'))) ->> 'status',
  'finalized',
  'api.finalize_pay_run transitions run status to finalized'
);

select is(
  (select s.deducted_run_id from public.shortages s where s.id = pg_temp.did('sh_ded')),
  pg_temp.did('run1'),
  'api.finalize_pay_run marks deducted shortages with deducted_run_id'
);

select is(
  (select s.deducted_run_id from public.shortages s where s.id = pg_temp.did('sh_excl')),
  null,
  'api.finalize_pay_run leaves excluded shortage undeducted'
);

select is(
  (select l.status::text from public.loans l where l.id = pg_temp.did('loan_full')),
  'paid',
  'api.finalize_pay_run marks loan paid when all installments are settled'
);

select is(
  (select l.status::text from public.loans l where l.id = pg_temp.did('loan_part')),
  'released',
  'api.finalize_pay_run keeps loan released when future installments remain unpaid'
);

select is(
  (select i.paid from public.installments i where i.loan_id = pg_temp.did('loan_part') and i.seq = 1),
  true,
  'api.finalize_pay_run marks due installment paid'
);

select is(
  (select i.paid from public.installments i where i.loan_id = pg_temp.did('loan_part') and i.seq = 2),
  false,
  'api.finalize_pay_run leaves future installment unpaid'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_pay_line_days(%L, %L, ''{"daysWorked":5}''::jsonb)', pg_temp.did('run1'), pg_temp.did('rider'))),
  pg_temp.err(409, 'payroll.finalized', 'This pay run is finalized.'),
  'api.update_pay_line_days rejects finalized run'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.add_pay_adjustment(%L, %L::jsonb)', pg_temp.did('run1'), jsonb_build_object('employeeId', pg_temp.did('rider'), 'amount', 100, 'reason', 'Late'))),
  pg_temp.err(409, 'payroll.finalized', 'This pay run is finalized.'),
  'api.add_pay_adjustment rejects finalized run'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.recompute_pay_run(%L)', pg_temp.did('run1'))),
  pg_temp.err(409, 'payroll.finalized', 'This pay run is finalized.'),
  'api.recompute_pay_run rejects finalized run'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.finalize_pay_run(%L)', pg_temp.did('run1'))),
  pg_temp.err(409, 'payroll.finalized', 'This pay run is finalized.'),
  'api.finalize_pay_run rejects already finalized run'
);

select is(
  exists (
    select 1
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', 'select api.list_pay_runs()')) as r (elem)
    where r.elem ->> 'id' = pg_temp.did('run1')::text
      and (r.elem ->> 'grossTotal')::bigint = 305000
  ),
  true,
  'api.list_pay_runs returns finalized run with aggregated grossTotal'
);

select is(
  position('+00:00' in pg_temp.rpc('owner', 'owner', format('select api.get_pay_run(%L)', pg_temp.did('run1')))::text),
  0,
  'api.get_pay_run formats all timestamps without +00:00'
);

select is(
  has_function_privilege('authenticated', 'app.lock_draft_pay_run(uuid)', 'execute'),
  false,
  'authenticated cannot execute internal app.lock_draft_pay_run'
);

select is(
  has_function_privilege('authenticated', 'app.save_pay_line(jsonb)', 'execute'),
  false,
  'authenticated cannot execute internal app.save_pay_line'
);

select is(
  (select h.name from seed.hooks h where h.idx = 15),
  'payroll',
  'seed hook 90 is registered at idx 15'
);

do $$
begin
  perform set_config('wrs.now', '', true);
  perform pg_temp.clear_pay_runs(array['daily', 'semi_monthly']::public.pay_frequency[]);
  perform seed.run_history(2, array[15]);
  perform pg_temp.as_postgres();
end;
$$;

select is(
  (select count(*) from public.pay_runs r where r.frequency in ('daily', 'semi_monthly') and r.status = 'finalized'),
  4::bigint,
  'seed hook 90 finalizes 2 runs per frequency for daily and semi_monthly'
);

select is(
  (select count(*) from public.pay_runs r where r.frequency in ('daily', 'semi_monthly') and r.status = 'draft'),
  2::bigint,
  'seed hook 90 creates 1 draft run per frequency for daily and semi_monthly'
);

select is(
  (select count(*) >= 6 from public.pay_lines l join public.pay_runs r on r.id = l.run_id where r.frequency in ('daily', 'semi_monthly')),
  true,
  'seed hook 90 populates pay lines across seeded runs'
);

select is(
  position('+00:00' in pg_temp.rpc('owner', 'owner', 'select api.list_pay_runs()')::text),
  0,
  'api.list_pay_runs emits no +00:00 after seed hook 90'
);

select * from finish();
rollback;
