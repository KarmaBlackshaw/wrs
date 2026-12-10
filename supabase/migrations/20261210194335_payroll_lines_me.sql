create function app.compute_pay_line(
  run_id uuid,
  period_start date,
  period_end date,
  employee_id uuid,
  days_worked_override integer default null,
  has_override boolean default false
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  plan app.pay_plan_v;
  period_end_at timestamptz := app.manila_day_start(compute_pay_line.period_end + 1) - interval '1 millisecond';
  plans app.pay_plan_v[];
  is_rider boolean;
  stored_override integer;
  line_adjustments jsonb;
  adjustments_total bigint;
  debts jsonb;
  cap_setting numeric;
  leave_paid integer;
  leave_unpaid integer;
  period_working_days integer;
  trip_day_count integer := 0;
  total_delivered bigint := 0;
  incentive bigint := 0;
  quota integer;
  per_container integer;
  prefill integer;
  effective_override integer;
  days_worked integer;
  is_per_day boolean;
  base bigint;
  day_rate bigint;
  gross bigint;
  credit_delta bigint := 0;
  credit_given bigint := 0;
  room bigint;
  debt_elem jsonb;
  debt_amount bigint;
  applied bigint;
  deductions jsonb := '[]'::jsonb;
  deductions_total bigint := 0;
  owed bigint := 0;
  credit_deducted bigint := 0;
  credit_applied bigint;
  credit_recovered bigint;
  credit_held bigint;
  credit_payback bigint;
  unpaid_leave_amount bigint;
  unpaid_applied bigint;
  settled bigint;
  emp_name text;
begin
  plan := app.plan_in_effect(compute_pay_line.employee_id, compute_pay_line.period_end);

  if plan.id is null then
    perform app.raise_error(422, 'reference.not_found', 'The employee has no pay plan for this period.', jsonb_build_object('field', 'employeeId'));
  end if;

  plans := array(select p from app.list_pay_plans(compute_pay_line.employee_id) p);

  select exists (
    select 1
    from public.employee_roles er
    where er.employee_id = compute_pay_line.employee_id
      and er.role = 'rider'
  )
  into is_rider;

  select l.days_worked_override
  into stored_override
  from public.pay_lines l
  where l.run_id = compute_pay_line.run_id
    and l.employee_id = compute_pay_line.employee_id;

  select
    coalesce(jsonb_agg(app.to_pay_adjustment(a) order by a.created_at, a.id), '[]'::jsonb),
    coalesce(sum(a.amount), 0)::bigint
  into line_adjustments, adjustments_total
  from app.pay_adjustments_v a
  where a.run_id = compute_pay_line.run_id
    and a.employee_id = compute_pay_line.employee_id;

  debts := app.debts_due(compute_pay_line.employee_id, compute_pay_line.run_id, compute_pay_line.period_start, compute_pay_line.period_end);
  cap_setting := (app.require_value_at('pay.deductionCapPct', period_end_at) #>> '{}')::numeric;

  select l.paid, l.unpaid
  into leave_paid, leave_unpaid
  from app.leave_days(compute_pay_line.employee_id, compute_pay_line.period_start, compute_pay_line.period_end, plans) l;

  period_working_days := app.working_days(compute_pay_line.period_start, compute_pay_line.period_end, plans);

  quota := coalesce(plan.quota, (app.require_value_at('rider.dailyQuota', period_end_at) #>> '{}')::integer);
  per_container := coalesce(plan.incentive_per_container, (app.require_value_at('rider.incentivePerContainer', period_end_at) #>> '{}')::integer);

  if is_rider then
    select
      count(*)::integer,
      coalesce(sum(td.delivered), 0)::bigint,
      coalesce(sum(greatest(0, td.delivered - quota) * per_container), 0)::bigint
    into trip_day_count, total_delivered, incentive
    from app.rider_trip_days(compute_pay_line.employee_id, compute_pay_line.period_start, compute_pay_line.period_end) td;
  end if;

  prefill := case when is_rider then trip_day_count else period_working_days - leave_paid - leave_unpaid end;
  effective_override := case when compute_pay_line.has_override then compute_pay_line.days_worked_override else stored_override end;
  days_worked := coalesce(effective_override, prefill);

  is_per_day := plan.rate_basis = 'per_day';
  base := case when is_per_day then plan.base_rate::bigint * (days_worked + leave_paid) else plan.base_rate::bigint end;
  day_rate := case when is_per_day or period_working_days = 0 then 0 else app.js_round(plan.base_rate::numeric / period_working_days) end;

  gross := base + incentive + adjustments_total;

  if is_rider then
    select rc.delta, rc.given
    into credit_delta, credit_given
    from app.rider_credit(compute_pay_line.employee_id, compute_pay_line.run_id, compute_pay_line.period_start, compute_pay_line.period_end) rc;
  end if;

  room := greatest(0, floor((gross::numeric * coalesce(plan.deduction_cap_pct::numeric, cap_setting)) / 100.0)::bigint);

  for debt_elem in select value from jsonb_array_elements(debts) loop
    debt_amount := (debt_elem ->> 'amount')::bigint;
    applied := least(debt_amount, room);
    room := room - applied;
    deductions := deductions || jsonb_build_array(debt_elem || jsonb_build_object('amount', applied));
    deductions_total := deductions_total + applied;
    owed := owed + debt_amount;
  end loop;

  if credit_delta > 0 then
    credit_deducted := least(credit_delta, room);
    room := room - credit_deducted;
    credit_applied := credit_deducted;

    if credit_deducted > 0 then
      deductions := deductions || jsonb_build_array(
        jsonb_build_object('kind', 'credit', 'amount', credit_deducted, 'refId', null, 'note', 'Unpaid rider credit')
      );
      deductions_total := deductions_total + credit_deducted;
    end if;
  else
    credit_applied := credit_delta;
  end if;

  unpaid_leave_amount := leave_unpaid::bigint * day_rate;
  owed := owed + unpaid_leave_amount;

  if unpaid_leave_amount > 0 then
    unpaid_applied := least(unpaid_leave_amount, room);
    room := room - unpaid_applied;
    deductions := deductions || jsonb_build_array(
      jsonb_build_object(
        'kind', 'unpaid_leave',
        'amount', unpaid_applied,
        'refId', null,
        'note', leave_unpaid::text || case when leave_unpaid = 1 then ' day over PTO' else ' days over PTO' end
      )
    );
    deductions_total := deductions_total + unpaid_applied;
  end if;

  settled := deductions_total - credit_deducted;
  credit_recovered := greatest(0, credit_given - credit_delta);
  credit_held := credit_recovered + credit_applied;
  credit_payback := greatest(0, -credit_delta);

  select coalesce(app.full_name(e.first_name, e.last_name), '')
  into emp_name
  from public.employees e
  where e.id = compute_pay_line.employee_id;

  return jsonb_build_object(
    'runId', compute_pay_line.run_id,
    'employeeId', compute_pay_line.employee_id,
    'employeeName', coalesce(emp_name, ''),
    'daysWorked', days_worked,
    'daysWorkedOverride', effective_override,
    'delivered', total_delivered,
    'base', base,
    'incentive', incentive,
    'adjustments', line_adjustments,
    'adjustmentsTotal', adjustments_total,
    'deductions', deductions,
    'deductionsTotal', deductions_total,
    'creditHeld', credit_held,
    'creditRecovered', credit_recovered,
    'creditPayback', credit_payback,
    'paidLeaveDays', leave_paid,
    'unpaidLeaveDays', leave_unpaid,
    'carriedOver', owed - settled,
    'gross', gross,
    'net', gross - deductions_total + credit_payback
  );
end;
$$;

create function app.stored_pay_lines(run_id uuid, employee_id uuid default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with rows as (
    select
      l.run_id,
      l.employee_id,
      app.full_name(e.first_name, e.last_name) as employee_name,
      e.last_name,
      e.first_name,
      l.days_worked,
      l.days_worked_override,
      l.delivered,
      l.base,
      l.incentive,
      l.adjustments as adjustments_total,
      coalesce(
        (
          select jsonb_agg(app.to_pay_adjustment(a) order by a.created_at, a.id)
          from app.pay_adjustments_v a
          where a.run_id = l.run_id and a.employee_id = l.employee_id
        ),
        '[]'::jsonb
      ) as adjustments,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'kind', d.elem -> 'kind',
              'amount', d.elem -> 'amount',
              'refId', d.elem -> 'refId',
              'note', coalesce(d.elem -> 'note', 'null'::jsonb)
            )
            order by d.ord
          )
          from jsonb_array_elements(l.deductions) with ordinality as d (elem, ord)
        ),
        '[]'::jsonb
      ) as deductions,
      coalesce(
        (
          select sum((d.elem ->> 'amount')::bigint)
          from jsonb_array_elements(l.deductions) as d (elem)
        ),
        0
      )::bigint as deductions_total,
      l.credit_held,
      l.credit_recovered,
      l.paid_leave_days,
      l.unpaid_leave_days,
      l.carried_over,
      l.base::bigint + l.incentive::bigint + l.adjustments::bigint as gross,
      l.net
    from public.pay_lines l
    join public.employees e on e.id = l.employee_id
    where l.run_id = stored_pay_lines.run_id
      and (stored_pay_lines.employee_id is null or l.employee_id = stored_pay_lines.employee_id)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'runId', r.run_id,
        'employeeId', r.employee_id,
        'employeeName', r.employee_name,
        'daysWorked', r.days_worked,
        'daysWorkedOverride', r.days_worked_override,
        'delivered', r.delivered,
        'base', r.base,
        'incentive', r.incentive,
        'adjustments', r.adjustments,
        'adjustmentsTotal', r.adjustments_total,
        'deductions', r.deductions,
        'deductionsTotal', r.deductions_total,
        'creditHeld', r.credit_held,
        'creditRecovered', r.credit_recovered,
        'creditPayback', greatest(0, r.net - (r.gross - r.deductions_total)),
        'paidLeaveDays', r.paid_leave_days,
        'unpaidLeaveDays', r.unpaid_leave_days,
        'carriedOver', r.carried_over,
        'gross', r.gross,
        'net', r.net
      )
      order by r.last_name collate "und-x-icu", r.first_name collate "und-x-icu", r.employee_id
    ),
    '[]'::jsonb
  )
  from rows r
$$;

create function app.get_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  emp record;
  emp_roles jsonb;
begin
  if uid is null then
    perform app.raise_error(401, 'unauthorized', 'Your session has expired. Log in again.');
  end if;

  select e.id, e.username, e.first_name, e.last_name, e.phone, e.active
  into emp
  from public.employees e
  where e.id = uid;

  if not found then
    perform app.raise_error(401, 'unauthorized', 'Your session has expired. Log in again.');
  end if;

  if not emp.active then
    perform app.raise_error(403, 'auth.inactive', 'This account is inactive.');
  end if;

  select coalesce(jsonb_agg(er.role order by er.role), '[]'::jsonb)
  into emp_roles
  from public.employee_roles er
  where er.employee_id = emp.id;

  return jsonb_build_object(
    'id', emp.id,
    'username', emp.username,
    'firstName', emp.first_name,
    'lastName', emp.last_name,
    'phone', emp.phone,
    'roles', emp_roles
  );
end;
$$;

create function app.get_me_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.actor()).id;
  payslips jsonb;
  loan_rows jsonb;
  pto jsonb;
begin
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'runId', l.run_id,
        'periodStart', r.period_start,
        'periodEnd', r.period_end,
        'net', l.net
      )
      order by r.period_end desc, r.id desc
    ),
    '[]'::jsonb
  )
  into payslips
  from public.pay_lines l
  join public.pay_runs r on r.id = l.run_id
  where l.employee_id = actor_id
    and r.status = 'finalized';

  select coalesce(jsonb_agg(app.to_loan(v) order by v.created_at desc, v.id desc), '[]'::jsonb)
  into loan_rows
  from app.loan_query v
  where v.employee_id = actor_id;

  pto := app.pto_balance(actor_id, extract(year from app.manila_today())::integer);

  return jsonb_build_object(
    'payslips', payslips,
    'loans', app.with_installments(loan_rows),
    'pto', pto
  );
end;
$$;

create function app.get_my_payslip(run_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.actor()).id;
  run_row record;
  line jsonb;
begin
  if run_id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'runId'));
  end if;

  select r.frequency, r.period_start, r.period_end, r.status, r.finalized_at
  into run_row
  from public.pay_runs r
  where r.id = get_my_payslip.run_id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Pay run not found.');
  end if;

  if run_row.status <> 'finalized' or run_row.finalized_at is null then
    perform app.raise_error(404, 'payroll.run_not_finalized', 'The payslip is available once the run is finalized.');
  end if;

  line := app.stored_pay_lines(get_my_payslip.run_id, actor_id) -> 0;

  if line is null then
    perform app.raise_error(404, 'not_found', 'Payslip not found.');
  end if;

  return line || jsonb_build_object(
    'frequency', run_row.frequency,
    'periodStart', run_row.period_start,
    'periodEnd', run_row.period_end,
    'finalizedAt', app.iso(run_row.finalized_at)
  );
end;
$$;

create function api.get_me()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_me()
$$;

create function api.get_me_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_me_summary()
$$;

create function api.get_my_payslip(run_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_my_payslip(run_id)
$$;

revoke execute on function app.compute_pay_line(uuid, date, date, uuid, integer, boolean) from public, anon, authenticated;
revoke execute on function app.stored_pay_lines(uuid, uuid) from public, anon, authenticated;

revoke execute on function app.get_me() from public, anon;
revoke execute on function app.get_me_summary() from public, anon;
revoke execute on function app.get_my_payslip(uuid) from public, anon;
grant execute on function app.get_me() to authenticated;
grant execute on function app.get_me_summary() to authenticated;
grant execute on function app.get_my_payslip(uuid) to authenticated;

revoke execute on function api.get_me() from public, anon;
revoke execute on function api.get_me_summary() from public, anon;
revoke execute on function api.get_my_payslip(uuid) from public, anon;
grant execute on function api.get_me() to authenticated;
grant execute on function api.get_me_summary() to authenticated;
grant execute on function api.get_my_payslip(uuid) to authenticated;
