create function app.record_expense(body jsonb, is_drawer boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
  input jsonb := app.expense_input(body, false);
  expense_id uuid := gen_random_uuid();
  session_id uuid;
  restock_consumable_id uuid := (input ->> 'consumableId')::uuid;
  restock_qty numeric := (input ->> 'qty')::numeric;
  receipt_id uuid := (input ->> 'receiptFileId')::uuid;
begin
  if is_drawer then
    session_id := (app.require_open() ->> 'id')::uuid;
  end if;

  perform app.require_exists('expense_categories', (input ->> 'categoryId')::uuid, 'categoryId');

  if receipt_id is not null then
    perform app.require_exists('files', receipt_id, 'receiptFileId');
  end if;

  if restock_consumable_id is not null and restock_qty is not null then
    perform app.add_stock_entry(restock_consumable_id, 'restock', restock_qty, null, 'expense', expense_id);
  end if;

  insert into public.expenses (id, category_id, amount, date, paid_by, source, drawer_session_id, receipt_file_id, note, consumable_id, qty)
  values (
    expense_id,
    (input ->> 'categoryId')::uuid,
    (input ->> 'amount')::integer,
    app.manila_today(),
    actor_id,
    case when is_drawer then 'drawer' else 'owner' end::public.expense_source,
    session_id,
    receipt_id,
    input ->> 'note',
    restock_consumable_id,
    restock_qty
  );

  return app.load_expense(expense_id);
end;
$$;

create or replace function app.create_expense(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_permission('expenses.manage', 'expenses.record');
  is_drawer boolean := actor.workspace = 'cashier';
begin
  if not is_drawer and not app.has_permission('expenses.manage') then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  return app.record_expense(body, is_drawer);
end;
$$;

create or replace function app.release_loan(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_permission('payroll.manage');
  file_id uuid;
  category_id uuid;
  loan app.loan_query;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  file_id := app.require_uuid(body -> 'authorizationFileId', 'authorizationFileId');

  perform app.lock_requested_loan(release_loan.id);

  if not exists (select 1 from public.files f where f.id = file_id) then
    perform app.raise_error(
      422,
      'loan.authorization_required',
      'Attach the signed IOU photo before releasing.',
      jsonb_build_object('field', 'authorizationFileId')
    );
  end if;

  select c.id into category_id
  from public.expense_categories c
  where lower(c.name) = lower('Loans and advances');

  if category_id is null then
    perform app.raise_error(
      422,
      'reference.not_found',
      'The "Loans and advances" expense category is missing.',
      jsonb_build_object('field', 'categoryId')
    );
  end if;

  update public.loans l
  set status = 'released', authorization_file_id = file_id, approved_by = actor.id, released_at = app.now(), decided_at = app.now()
  where l.id = release_loan.id;

  select q.* into loan
  from app.loan_query q
  where q.id = release_loan.id;

  perform app.record_expense(
    jsonb_build_object(
      'categoryId', category_id,
      'amount', loan.principal,
      'note', case when loan.type = 'advance' then 'Advance' else 'Loan' end || ' — ' || loan.employee_name
    ),
    false
  );

  insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid, pay_run_id)
  select d.loan_id, d.seq, d.due, d.principal_part, d.interest_part, d.paid, d.pay_run_id
  from app.dated_schedule(loan, app.manila_today()) d;

  return app.get_loan(release_loan.id);
end;
$$;

create or replace function app.get_loan_schedule(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  loan app.loan_query;
  stored jsonb;
begin
  select l.* into loan
  from app.loan_query l
  where l.id = get_loan_schedule.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Loan not found.');
  end if;

  if not app.has_permission('payroll.view') and loan.employee_id <> actor.id then
    perform app.raise_error(403, 'auth.role_forbidden', 'This loan belongs to another employee.');
  end if;

  select jsonb_agg(app.to_installment(i) order by i.seq) into stored
  from public.installments i
  where i.loan_id = loan.id;

  if stored is not null then
    return stored;
  end if;

  return coalesce(
    (select jsonb_agg(app.to_installment(d) order by d.seq) from app.dated_schedule(loan, app.manila_today()) d),
    '[]'::jsonb
  );
end;
$$;

create or replace function app.list_products(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  include_inactive_text text := nullif(query ->> 'includeInactive', '');
  should_include_inactive boolean;
begin
  if include_inactive_text is not null and not include_inactive_text = any (array['yes', 'no']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'includeInactive'));
  end if;

  should_include_inactive := include_inactive_text = 'yes';

  if should_include_inactive and not app.has_permission('inventory.view') then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  return (
    select coalesce(
      jsonb_agg(
        app.product_json(p.id)
        order by coalesce(root.created_at, p.created_at), coalesce(p.parent_id, p.id), p.parent_id is not null, p.created_at, p.id
      ),
      '[]'::jsonb
    )
    from public.products p
    left join public.products root on root.id = p.parent_id
    where should_include_inactive or p.active
  );
end;
$$;

create or replace function app.create_pay_run(body jsonb)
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
  perform app.require_permission('payroll.manage');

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

  perform pg_advisory_xact_lock(hashtext('app.create_pay_run'));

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

create or replace function app.list_approvals(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  status_text text := nullif(query ->> 'status', '');
  total bigint;
  items jsonb;
  can_manage_sales boolean;
  can_manage_customers boolean;
  can_manage_trips boolean;
  can_manage_payroll boolean;
begin
  perform app.require_permission('sales.manage', 'sales.customers_manage', 'trips.manage', 'payroll.manage', 'reports.view');

  can_manage_sales := app.has_permission('sales.manage');
  can_manage_customers := app.has_permission('sales.customers_manage');
  can_manage_trips := app.has_permission('trips.manage');
  can_manage_payroll := app.has_permission('payroll.manage');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  if status_text is not null and not status_text = any (array['pending', 'handled']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'status'));
  end if;

  with feed as (
    select 'void'::text as kind, v.id, v.created_at, case when v.status = 'pending' then 'pending' else 'handled' end as status
    from public.voids v
    where can_manage_sales and (v.status = 'pending' or v.decided_at > v.created_at)
    union all
    select 'loan', l.id, l.created_at, case when l.status = 'requested' then 'pending' else 'handled' end
    from public.loans l
    where can_manage_payroll
    union all
    select 'waiver', a.id, a.created_at, case when a.status = 'pending' then 'pending' else 'handled' end
    from public.approval_requests a
    where can_manage_customers and a.kind = 'waiver'
    union all
    select 'customer', c.id, c.created_at, 'pending'
    from public.customers c
    where can_manage_customers and c.status = 'pending'
    union all
    select 'sync_conflict', s.id, s.created_at, case when s.status = 'pending' then 'pending' else 'handled' end
    from public.sync_conflicts s
    where can_manage_trips
  ),
  filtered as (
    select f.kind, f.id, f.created_at
    from feed f
    where status_text is null or f.status = status_text
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(
        jsonb_build_object(
          'kind', p.kind,
          'id', p.id,
          'createdAt', app.iso(p.created_at),
          'requestedByName', h.requested_by_name,
          'status', case when d.decision is null then 'pending' else 'handled' end,
          'decision', d.decision,
          'decidedByName', h.decided_by_name,
          'decidedAt', app.iso(h.decided_at),
          'decisionReason', h.decision_reason,
          'item', h.item
        )
        order by p.created_at desc, p.id desc
      )
      from (
        select f.kind, f.id, f.created_at
        from filtered f
        order by f.created_at desc, f.id desc
        offset bounds.skip
        limit bounds.page_size
      ) p
      cross join lateral (
        select
          app.with_void_refunds(jsonb_build_array(app.to_void(v))) -> 0 as item,
          v.requested_by_name,
          v.approved_by_name as decided_by_name,
          v.decided_at,
          v.decision_reason::text as decision_reason,
          v.status::text as item_status
        from app.void_query v
        where p.kind = 'void' and v.id = p.id
        union all
        select
          app.with_installments(jsonb_build_array(app.to_loan(l))) -> 0,
          l.employee_name,
          l.approved_by_name,
          l.decided_at,
          l.decision_reason::text,
          l.status::text
        from app.loan_query l
        where p.kind = 'loan' and l.id = p.id
        union all
        select
          app.to_waiver_request(w),
          w.requested_by_name,
          w.decided_by_name,
          w.decided_at,
          w.decision_reason::text,
          w.status::text
        from app.waiver_request_query w
        where p.kind = 'waiver' and w.id = p.id
        union all
        select
          app.to_customer(c),
          coalesce((
            select app.full_name(e.first_name, e.last_name)
            from public.customer_ownerships o
            join public.employees e on e.id = o.by_employee_id
            where o.customer_id = c.id and o.event = 'created'
            order by o.created_at, o.id
            limit 1
          ), ''),
          null::text,
          null::timestamptz,
          null::text,
          'pending'
        from app.customer_v c
        where p.kind = 'customer' and c.id = p.id
        union all
        select
          app.to_sync_conflict(s),
          s.rider_name,
          s.decided_by_name,
          s.decided_at,
          s.decision_reason::text,
          s.status::text
        from app.sync_conflict_v s
        where p.kind = 'sync_conflict' and s.conflict_id = p.id
      ) h
      cross join lateral (
        select case h.item_status
          when 'approved' then 'approved'
          when 'released' then 'approved'
          when 'paid' then 'approved'
          when 'rejected' then 'rejected'
          when 'accepted' then 'accepted'
          when 'voided' then 'voided'
        end as decision
      ) d
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create or replace function app.compute_pay_line(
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

  is_rider := app.employee_has_permission(compute_pay_line.employee_id, 'trips.drive');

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

revoke execute on function app.record_expense(jsonb, boolean) from public, anon, authenticated;
