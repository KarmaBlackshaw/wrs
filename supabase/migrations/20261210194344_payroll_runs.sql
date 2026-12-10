create view app.pay_run_v
with (security_invoker = true)
as
select
  r.id,
  r.frequency,
  r.period_start,
  r.period_end,
  r.status,
  r.finalized_by as finalized_by_id,
  app.full_name(f.first_name, f.last_name) as finalized_by_name,
  r.finalized_at,
  r.created_at,
  r.updated_at
from public.pay_runs r
left join public.employees f on f.id = r.finalized_by;

create function app.to_pay_run(
  run_row app.pay_run_v,
  gross_total bigint,
  deductions_total bigint,
  net_total bigint
)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', run_row.id,
    'frequency', run_row.frequency,
    'period_start', run_row.period_start,
    'period_end', run_row.period_end,
    'status', run_row.status,
    'finalized_by_id', run_row.finalized_by_id,
    'finalized_by_name', run_row.finalized_by_name,
    'finalized_at', app.iso(run_row.finalized_at),
    'gross_total', to_pay_run.gross_total,
    'deductions_total', to_pay_run.deductions_total,
    'net_total', to_pay_run.net_total,
    'created_at', app.iso(run_row.created_at),
    'updated_at', app.iso(run_row.updated_at)
  ))
$$;

create function app.lock_draft_pay_run(id uuid)
returns app.pay_run_v
language plpgsql
volatile
set search_path = ''
as $$
declare
  run_row app.pay_run_v;
begin
  perform 1 from public.pay_runs r where r.id = lock_draft_pay_run.id for update;

  select * into run_row from app.pay_run_v r where r.id = lock_draft_pay_run.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Pay run not found.');
  end if;

  if run_row.status = 'finalized' then
    perform app.raise_error(409, 'payroll.finalized', 'This pay run is finalized.');
  end if;

  return run_row;
end;
$$;

create function app.save_pay_line(line jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  insert into public.pay_lines (
    run_id,
    employee_id,
    days_worked,
    days_worked_override,
    delivered,
    base,
    incentive,
    adjustments,
    deductions,
    credit_held,
    credit_recovered,
    paid_leave_days,
    unpaid_leave_days,
    carried_over,
    net
  )
  values (
    (line ->> 'runId')::uuid,
    (line ->> 'employeeId')::uuid,
    (line ->> 'daysWorked')::integer,
    (line ->> 'daysWorkedOverride')::integer,
    (line ->> 'delivered')::integer,
    (line ->> 'base')::integer,
    (line ->> 'incentive')::integer,
    (line ->> 'adjustmentsTotal')::integer,
    coalesce(line -> 'deductions', '[]'::jsonb),
    (line ->> 'creditHeld')::integer,
    (line ->> 'creditRecovered')::integer,
    (line ->> 'paidLeaveDays')::smallint,
    (line ->> 'unpaidLeaveDays')::smallint,
    (line ->> 'carriedOver')::integer,
    (line ->> 'net')::integer
  )
  on conflict (run_id, employee_id) do update
  set
    days_worked = excluded.days_worked,
    days_worked_override = excluded.days_worked_override,
    delivered = excluded.delivered,
    base = excluded.base,
    incentive = excluded.incentive,
    adjustments = excluded.adjustments,
    deductions = excluded.deductions,
    credit_held = excluded.credit_held,
    credit_recovered = excluded.credit_recovered,
    paid_leave_days = excluded.paid_leave_days,
    unpaid_leave_days = excluded.unpaid_leave_days,
    carried_over = excluded.carried_over,
    net = excluded.net;
end;
$$;

create function app.eligible_pay_employee_ids(frequency public.pay_frequency, period_end date)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select distinct p.employee_id
  from public.pay_plans p
  join public.employees e on e.id = p.employee_id
  where e.active
    and p.frequency = eligible_pay_employee_ids.frequency
    and p.effective_from <= eligible_pay_employee_ids.period_end
    and (p.effective_to is null or p.effective_to >= eligible_pay_employee_ids.period_end)
$$;

create function app.require_pay_line(run_id uuid, employee_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.pay_lines l
    where l.run_id = require_pay_line.run_id
      and l.employee_id = require_pay_line.employee_id
  ) then
    perform app.raise_error(422, 'reference.not_found', 'The employee has no line in this pay run.', jsonb_build_object('field', 'employeeId'));
  end if;
end;
$$;

create function app.pay_run_detail(id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  run_row app.pay_run_v;
  lines jsonb;
  gross_total bigint;
  deductions_total bigint;
  net_total bigint;
begin
  select * into run_row from app.pay_run_v r where r.id = pay_run_detail.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Pay run not found.');
  end if;

  lines := app.stored_pay_lines(pay_run_detail.id);

  select
    coalesce(sum((l.elem ->> 'gross')::bigint), 0)::bigint,
    coalesce(sum((l.elem ->> 'deductionsTotal')::bigint), 0)::bigint,
    coalesce(sum((l.elem ->> 'net')::bigint), 0)::bigint
  into gross_total, deductions_total, net_total
  from jsonb_array_elements(lines) as l (elem);

  return app.to_pay_run(run_row, gross_total, deductions_total, net_total) || jsonb_build_object('lines', lines);
end;
$$;

create function app.recompute_pay_lines(run_row app.pay_run_v)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  emp_id uuid;
begin
  for emp_id in
    select l.employee_id
    from public.pay_lines l
    where l.run_id = run_row.id
    union
    select e
    from app.eligible_pay_employee_ids(run_row.frequency, run_row.period_end) e
  loop
    perform app.save_pay_line(
      app.compute_pay_line(run_row.id, run_row.period_start, run_row.period_end, emp_id)
    );
  end loop;
end;
$$;

create function app.shortage_in_pay_run(run_id uuid, shortage_id uuid)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  line_employee_id uuid;
  shortage_deducted_run_id uuid;
  has_shortage boolean := false;
begin
  select (l.elem ->> 'employeeId')::uuid
  into line_employee_id
  from jsonb_array_elements(app.stored_pay_lines(shortage_in_pay_run.run_id)) as l (elem)
  where exists (
    select 1
    from jsonb_array_elements(l.elem -> 'deductions') as d (elem)
    where d.elem ->> 'kind' = 'shortage'
      and d.elem ->> 'refId' = shortage_in_pay_run.shortage_id::text
  )
  limit 1;

  select s.deducted_run_id, true
  into shortage_deducted_run_id, has_shortage
  from public.shortages s
  where s.id = shortage_in_pay_run.shortage_id
  for update;

  if line_employee_id is null or not coalesce(has_shortage, false) then
    perform app.raise_error(409, 'shortage.not_in_run', 'This shortage is not a deduction in this pay run.');
  end if;

  if shortage_deducted_run_id is not null then
    perform app.raise_error(409, 'shortage.already_deducted', 'This shortage was already deducted.');
  end if;

  return line_employee_id;
end;
$$;

create function app.list_pay_runs()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform app.require_role('owner');

  select coalesce(
    jsonb_agg(
      app.to_pay_run(
        r,
        coalesce(t.gross_total, 0),
        coalesce(t.deductions_total, 0),
        coalesce(t.net_total, 0)
      )
      order by r.period_start desc, r.id
    ),
    '[]'::jsonb
  )
  into result
  from app.pay_run_v r
  left join (
    select
      l.run_id,
      sum(l.base::bigint + l.incentive::bigint + l.adjustments::bigint)::bigint as gross_total,
      sum(
        coalesce(
          (
            select sum((d.elem ->> 'amount')::bigint)
            from jsonb_array_elements(l.deductions) as d (elem)
          ),
          0
        )
      )::bigint as deductions_total,
      sum(l.net::bigint)::bigint as net_total
    from public.pay_lines l
    group by l.run_id
  ) t on t.run_id = r.id;

  return result;
end;
$$;

create function app.get_pay_run(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  if id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  return app.pay_run_detail(id);
end;
$$;

create function app.create_pay_run(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  freq_text text;
  freq public.pay_frequency;
  start_text text;
  end_text text;
  p_start date;
  p_end date;
  overlap_id uuid;
  draft_id uuid;
  new_id uuid := gen_random_uuid();
  emp_id uuid;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  freq_text := case when jsonb_typeof(body -> 'frequency') = 'string' then body ->> 'frequency' end;

  if freq_text is null or not freq_text = any (enum_range(null::public.pay_frequency)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'frequency'));
  end if;

  start_text := case when jsonb_typeof(body -> 'periodStart') = 'string' then body ->> 'periodStart' end;

  if start_text is null or not app.is_iso_date(start_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'periodStart'));
  end if;

  end_text := case when jsonb_typeof(body -> 'periodEnd') = 'string' then body ->> 'periodEnd' end;

  if end_text is null or not app.is_iso_date(end_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'periodEnd'));
  end if;

  freq := freq_text::public.pay_frequency;
  p_start := start_text::date;
  p_end := end_text::date;

  if p_start > p_end then
    perform app.raise_error(422, 'validation', 'The period must start on or before its end.', jsonb_build_object('field', 'periodEnd'));
  end if;

  perform 1
  from public.employees e
  where e.id in (select er.employee_id from public.employee_roles er where er.role = 'owner')
  order by e.id
  for update;

  select r.id
  into overlap_id
  from public.pay_runs r
  where r.frequency = freq
    and r.period_start <= p_end
    and r.period_end >= p_start
  for update
  limit 1;

  if overlap_id is not null then
    perform app.raise_error(409, 'payroll.overlap', 'This period overlaps another pay run.', jsonb_build_object('runId', overlap_id));
  end if;

  select r.id
  into draft_id
  from public.pay_runs r
  where r.frequency = freq
    and r.status = 'draft'
  for update
  limit 1;

  if draft_id is not null then
    perform app.raise_error(409, 'payroll.overlap', 'Finalize the open draft run first.', jsonb_build_object('runId', draft_id));
  end if;

  insert into public.pay_runs (id, created_at, frequency, period_start, period_end, status)
  values (new_id, date_trunc('milliseconds', app.now()), freq, p_start, p_end, 'draft');

  for emp_id in select e from app.eligible_pay_employee_ids(freq, p_end) e loop
    perform app.save_pay_line(app.compute_pay_line(new_id, p_start, p_end, emp_id));
  end loop;

  return app.pay_run_detail(new_id);
end;
$$;

create function app.update_pay_line_days(id uuid, employee_id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  run_row app.pay_run_v;
begin
  perform app.require_role('owner');

  if id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  if employee_id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'employeeId'));
  end if;

  if jsonb_typeof(body) is distinct from 'object' or not app.is_json_number(body -> 'daysWorked', 0, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'daysWorked'));
  end if;

  run_row := app.lock_draft_pay_run(id);
  perform app.require_pay_line(id, employee_id);
  perform app.save_pay_line(
    app.compute_pay_line(id, run_row.period_start, run_row.period_end, employee_id, (body ->> 'daysWorked')::numeric::integer, true)
  );

  return app.pay_run_detail(id);
end;
$$;

create function app.add_pay_adjustment(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  emp_id uuid;
  reason_text text;
  run_row app.pay_run_v;
begin
  actor_id := (app.require_role('owner')).id;

  if id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  emp_id := app.require_uuid(body -> 'employeeId', 'employeeId');

  if not app.is_json_number(body -> 'amount', -2147483648, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'amount'));
  end if;

  reason_text := case when jsonb_typeof(body -> 'reason') = 'string' then app.js_trim(body ->> 'reason') end;

  if reason_text is null or char_length(reason_text) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reason'));
  end if;

  run_row := app.lock_draft_pay_run(id);
  perform app.require_pay_line(id, emp_id);

  insert into public.pay_line_adjustments (id, created_at, run_id, employee_id, amount, reason, created_by)
  values (gen_random_uuid(), date_trunc('milliseconds', app.now()), id, emp_id, (body ->> 'amount')::numeric::integer, reason_text, actor_id);

  perform app.save_pay_line(app.compute_pay_line(id, run_row.period_start, run_row.period_end, emp_id));

  return app.pay_run_detail(id);
end;
$$;

create function app.recompute_pay_run(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  run_row app.pay_run_v;
begin
  perform app.require_role('owner');

  if id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  run_row := app.lock_draft_pay_run(id);
  perform app.recompute_pay_lines(run_row);

  return app.pay_run_detail(id);
end;
$$;

create function app.exclude_pay_run_shortage(id uuid, shortage_id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  reason_text text;
  run_row app.pay_run_v;
  emp_id uuid;
begin
  perform app.require_role('owner');

  if id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  if shortage_id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'shortageId'));
  end if;

  reason_text := case when jsonb_typeof(body) = 'object' and jsonb_typeof(body -> 'reason') = 'string' then app.js_trim(body ->> 'reason') end;

  if reason_text is null or char_length(reason_text) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reason'));
  end if;

  run_row := app.lock_draft_pay_run(id);
  emp_id := app.shortage_in_pay_run(id, shortage_id);

  update public.shortages s
  set excluded_run_id = exclude_pay_run_shortage.id, exclusion_reason = reason_text
  where s.id = exclude_pay_run_shortage.shortage_id;

  perform app.save_pay_line(app.compute_pay_line(id, run_row.period_start, run_row.period_end, emp_id));

  return app.pay_run_detail(id);
end;
$$;

create function app.dismiss_pay_run_shortage(id uuid, shortage_id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  reason_text text;
  run_row app.pay_run_v;
  emp_id uuid;
begin
  actor_id := (app.require_role('owner')).id;

  if id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  if shortage_id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'shortageId'));
  end if;

  reason_text := case when jsonb_typeof(body) = 'object' and jsonb_typeof(body -> 'reason') = 'string' then app.js_trim(body ->> 'reason') end;

  if reason_text is null or char_length(reason_text) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reason'));
  end if;

  run_row := app.lock_draft_pay_run(id);
  emp_id := app.shortage_in_pay_run(id, shortage_id);

  update public.shortages s
  set dismissed_at = date_trunc('milliseconds', app.now()), dismiss_reason = reason_text, dismissed_by = actor_id
  where s.id = dismiss_pay_run_shortage.shortage_id;

  perform app.save_pay_line(app.compute_pay_line(id, run_row.period_start, run_row.period_end, emp_id));

  return app.pay_run_detail(id);
end;
$$;

create function app.finalize_pay_run(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  run_row app.pay_run_v;
  lines jsonb;
  shortage_ids uuid[];
  loan_ids uuid[];
begin
  actor_id := (app.require_role('owner')).id;

  if id is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  run_row := app.lock_draft_pay_run(id);
  perform app.recompute_pay_lines(run_row);

  lines := app.stored_pay_lines(id);

  select array(
    select distinct (d.elem ->> 'refId')::uuid
    from jsonb_array_elements(lines) as l (elem)
    cross join lateral jsonb_array_elements(l.elem -> 'deductions') as d (elem)
    where d.elem ->> 'kind' = 'shortage'
      and d.elem ->> 'refId' is not null
  )
  into shortage_ids;

  select array(
    select distinct (d.elem ->> 'refId')::uuid
    from jsonb_array_elements(lines) as l (elem)
    cross join lateral jsonb_array_elements(l.elem -> 'deductions') as d (elem)
    where d.elem ->> 'kind' in ('advance', 'loan')
      and d.elem ->> 'refId' is not null
  )
  into loan_ids;

  if cardinality(shortage_ids) > 0 then
    update public.shortages s
    set deducted_run_id = finalize_pay_run.id
    where s.id = any (shortage_ids)
      and s.deducted_run_id is null;
  end if;

  if cardinality(loan_ids) > 0 then
    update public.installments i
    set paid = true, pay_run_id = finalize_pay_run.id
    where i.loan_id = any (loan_ids)
      and not i.paid
      and i.due <= run_row.period_end;

    update public.loans l
    set status = 'paid'
    where l.id = any (loan_ids)
      and not exists (
        select 1
        from public.installments i
        where i.loan_id = l.id
          and not i.paid
      );
  end if;

  update public.pay_runs r
  set status = 'finalized', finalized_by = actor_id, finalized_at = date_trunc('milliseconds', app.now())
  where r.id = finalize_pay_run.id;

  return app.pay_run_detail(id);
end;
$$;

create function api.list_pay_runs()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_pay_runs()
$$;

create function api.get_pay_run(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_pay_run(id)
$$;

create function api.create_pay_run(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_pay_run(body)
$$;

create function api.update_pay_line_days(id uuid, employee_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_pay_line_days(id, employee_id, body)
$$;

create function api.add_pay_adjustment(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.add_pay_adjustment(id, body)
$$;

create function api.recompute_pay_run(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.recompute_pay_run(id)
$$;

create function api.exclude_pay_run_shortage(id uuid, shortage_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.exclude_pay_run_shortage(id, shortage_id, body)
$$;

create function api.dismiss_pay_run_shortage(id uuid, shortage_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.dismiss_pay_run_shortage(id, shortage_id, body)
$$;

create function api.finalize_pay_run(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.finalize_pay_run(id)
$$;

revoke all on app.pay_run_v from public, anon, authenticated;

revoke execute on function app.to_pay_run(app.pay_run_v, bigint, bigint, bigint) from public, anon, authenticated;
revoke execute on function app.lock_draft_pay_run(uuid) from public, anon, authenticated;
revoke execute on function app.save_pay_line(jsonb) from public, anon, authenticated;
revoke execute on function app.eligible_pay_employee_ids(public.pay_frequency, date) from public, anon, authenticated;
revoke execute on function app.require_pay_line(uuid, uuid) from public, anon, authenticated;
revoke execute on function app.pay_run_detail(uuid) from public, anon, authenticated;
revoke execute on function app.recompute_pay_lines(app.pay_run_v) from public, anon, authenticated;
revoke execute on function app.shortage_in_pay_run(uuid, uuid) from public, anon, authenticated;

revoke execute on function app.list_pay_runs() from public, anon;
revoke execute on function app.get_pay_run(uuid) from public, anon;
revoke execute on function app.create_pay_run(jsonb) from public, anon;
revoke execute on function app.update_pay_line_days(uuid, uuid, jsonb) from public, anon;
revoke execute on function app.add_pay_adjustment(uuid, jsonb) from public, anon;
revoke execute on function app.recompute_pay_run(uuid) from public, anon;
revoke execute on function app.exclude_pay_run_shortage(uuid, uuid, jsonb) from public, anon;
revoke execute on function app.dismiss_pay_run_shortage(uuid, uuid, jsonb) from public, anon;
revoke execute on function app.finalize_pay_run(uuid) from public, anon;

grant execute on function app.list_pay_runs() to authenticated;
grant execute on function app.get_pay_run(uuid) to authenticated;
grant execute on function app.create_pay_run(jsonb) to authenticated;
grant execute on function app.update_pay_line_days(uuid, uuid, jsonb) to authenticated;
grant execute on function app.add_pay_adjustment(uuid, jsonb) to authenticated;
grant execute on function app.recompute_pay_run(uuid) to authenticated;
grant execute on function app.exclude_pay_run_shortage(uuid, uuid, jsonb) to authenticated;
grant execute on function app.dismiss_pay_run_shortage(uuid, uuid, jsonb) to authenticated;
grant execute on function app.finalize_pay_run(uuid) to authenticated;

revoke execute on function api.list_pay_runs() from public, anon;
revoke execute on function api.get_pay_run(uuid) from public, anon;
revoke execute on function api.create_pay_run(jsonb) from public, anon;
revoke execute on function api.update_pay_line_days(uuid, uuid, jsonb) from public, anon;
revoke execute on function api.add_pay_adjustment(uuid, jsonb) from public, anon;
revoke execute on function api.recompute_pay_run(uuid) from public, anon;
revoke execute on function api.exclude_pay_run_shortage(uuid, uuid, jsonb) from public, anon;
revoke execute on function api.dismiss_pay_run_shortage(uuid, uuid, jsonb) from public, anon;
revoke execute on function api.finalize_pay_run(uuid) from public, anon;

grant execute on function api.list_pay_runs() to authenticated;
grant execute on function api.get_pay_run(uuid) to authenticated;
grant execute on function api.create_pay_run(jsonb) to authenticated;
grant execute on function api.update_pay_line_days(uuid, uuid, jsonb) to authenticated;
grant execute on function api.add_pay_adjustment(uuid, jsonb) to authenticated;
grant execute on function api.recompute_pay_run(uuid) to authenticated;
grant execute on function api.exclude_pay_run_shortage(uuid, uuid, jsonb) to authenticated;
grant execute on function api.dismiss_pay_run_shortage(uuid, uuid, jsonb) to authenticated;
grant execute on function api.finalize_pay_run(uuid) to authenticated;
