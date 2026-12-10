create view app.loan_query
with (security_invoker = true)
as
select
  l.id,
  l.employee_id,
  app.full_name(e.first_name, e.last_name) as employee_name,
  l.type,
  l.principal,
  l.rate_pct,
  l.method,
  l.term_months,
  l.status,
  l.authorization_file_id,
  l.approved_by as approved_by_id,
  app.full_name(a.first_name, a.last_name) as approved_by_name,
  l.released_at,
  l.decided_at,
  l.decision_reason,
  l.created_at,
  l.updated_at
from public.loans l
join public.employees e on e.id = l.employee_id
left join public.employees a on a.id = l.approved_by;

create function app.to_loan(loan app.loan_query)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', loan.id,
    'employee_id', loan.employee_id,
    'employee_name', loan.employee_name,
    'type', loan.type,
    'principal', loan.principal,
    'rate_pct', trim_scale(loan.rate_pct),
    'method', loan.method,
    'term_months', loan.term_months,
    'status', loan.status,
    'authorization_file_id', loan.authorization_file_id,
    'approved_by_id', loan.approved_by_id,
    'approved_by_name', loan.approved_by_name,
    'released_at', app.iso(loan.released_at),
    'decided_at', app.iso(loan.decided_at),
    'decision_reason', loan.decision_reason,
    'created_at', app.iso(loan.created_at),
    'updated_at', app.iso(loan.updated_at)
  ))
$$;

create function app.to_installment(installment public.installments)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(to_jsonb(installment))
$$;

create function app.schedule(principal integer, rate_pct numeric, method public.loan_method, term_months integer)
returns table (seq integer, principal_part integer, interest_part integer)
language sql
immutable
set search_path = ''
as $$
  select 1, schedule.principal, 0
  where schedule.method is null or schedule.term_months is null
  union all
  select
    g.i + 1,
    case when g.i = schedule.term_months - 1 then schedule.principal - p.part * g.i else p.part end,
    app.js_round(
      case when schedule.method = 'flat' then schedule.principal else schedule.principal - p.part * g.i end * schedule.rate_pct / 100
    )::integer
  from (select floor(schedule.principal::numeric / schedule.term_months)::integer as part) as p
  cross join generate_series(0, schedule.term_months - 1) as g (i)
  where schedule.method is not null and schedule.term_months is not null
  order by 1
$$;

create function app.dated_schedule(loan app.loan_query, start_date date)
returns setof public.installments
language sql
immutable
set search_path = ''
as $$
  select
    (dated_schedule.loan).id,
    s.seq,
    (dated_schedule.start_date + make_interval(months => case when (dated_schedule.loan).term_months is null then 0 else s.seq end))::date,
    s.principal_part,
    s.interest_part,
    false,
    null::uuid
  from app.schedule(
    (dated_schedule.loan).principal,
    (dated_schedule.loan).rate_pct,
    (dated_schedule.loan).method,
    (dated_schedule.loan).term_months
  ) as s
  order by s.seq
$$;

create function app.with_installments(rows jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      r.value || jsonb_build_object(
        'balance', (r.value ->> 'principal')::integer - coalesce((
          select sum(i.principal_part)
          from public.installments i
          where i.loan_id = (r.value ->> 'id')::uuid and i.paid
        ), 0),
        'nextInstallment', (
          select app.to_installment(i)
          from public.installments i
          where i.loan_id = (r.value ->> 'id')::uuid and not i.paid
          order by i.seq
          limit 1
        ),
        'preview', (
          select jsonb_build_object(
            'totalInterest', sum(s.interest_part),
            'installment', app.js_round(((r.value ->> 'principal')::integer + sum(s.interest_part))::numeric / count(*))
          )
          from app.schedule(
            (r.value ->> 'principal')::integer,
            (r.value ->> 'ratePct')::numeric,
            (r.value ->> 'method')::public.loan_method,
            (r.value ->> 'termMonths')::integer
          ) as s
        )
      )
      order by r.position
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(with_installments.rows) with ordinality as r (value, position)
$$;

create function app.get_loan(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  loan jsonb;
begin
  select app.to_loan(l) into loan
  from app.loan_query l
  where l.id = get_loan.id;

  if loan is null then
    perform app.raise_error(404, 'not_found', 'Loan not found.');
  end if;

  return app.with_installments(jsonb_build_array(loan)) -> 0;
end;
$$;

create function app.lock_requested_loan(id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  loan_status public.loan_status;
begin
  select l.status into loan_status
  from public.loans l
  where l.id = lock_requested_loan.id
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Loan not found.');
  end if;

  if loan_status <> 'requested' then
    perform app.raise_error(409, 'approval.not_pending', 'This request has already been decided.', jsonb_build_object('status', loan_status));
  end if;
end;
$$;

create function app.request_loan(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  loan_id uuid := gen_random_uuid();
  loan_type public.loan_type;
  loan_principal integer;
  loan_term_months numeric;
  max_amount numeric;
  max_term_months numeric;
  loan_rate_pct numeric;
  loan_method public.loan_method;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'type') is distinct from 'string' or not (body ->> 'type') = any (enum_range(null::public.loan_type)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'type'));
  end if;

  if not app.is_json_number(body -> 'principal', 1, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'principal'));
  end if;

  if jsonb_exists(body, 'termMonths') and not app.is_json_number(body -> 'termMonths', 1, 9007199254740991, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'termMonths'));
  end if;

  loan_type := (body ->> 'type')::public.loan_type;
  loan_principal := (body ->> 'principal')::numeric::integer;
  loan_term_months := (body ->> 'termMonths')::numeric;
  max_amount := coalesce(
    (app.plan_in_effect(actor.id, app.manila_today())).max_loan_amount_override,
    (app.require_value_at('loan.maxAmount', app.now()) #>> '{}')::numeric
  );

  if loan_principal > max_amount then
    perform app.raise_error(
      422,
      'loan.over_max',
      'The amount is over the maximum you can borrow.',
      jsonb_build_object('field', 'principal', 'max', max_amount)
    );
  end if;

  if loan_type = 'advance' then
    insert into public.loans (id, employee_id, type, principal, rate_pct, method, term_months, status)
    values (loan_id, actor.id, loan_type, loan_principal, 0, null, null, 'requested');

    return app.get_loan(loan_id);
  end if;

  if loan_term_months is null then
    perform app.raise_error(422, 'validation', 'A loan needs a term.', jsonb_build_object('field', 'termMonths'));
  end if;

  max_term_months := (app.require_value_at('loan.maxTermMonths', app.now()) #>> '{}')::numeric;
  loan_rate_pct := (app.require_value_at('loan.interestRatePct', app.now()) #>> '{}')::numeric;
  loan_method := (app.require_value_at('loan.interestMethod', app.now()) #>> '{}')::public.loan_method;

  if loan_term_months > max_term_months then
    perform app.raise_error(
      422,
      'loan.over_max',
      'The term is longer than the maximum allowed.',
      jsonb_build_object('field', 'termMonths', 'max', max_term_months)
    );
  end if;

  insert into public.loans (id, employee_id, type, principal, rate_pct, method, term_months, status)
  values (loan_id, actor.id, loan_type, loan_principal, loan_rate_pct, loan_method, loan_term_months::integer, 'requested');

  return app.get_loan(loan_id);
end;
$$;

create function app.list_loans(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  status_text text := nullif(query ->> 'status', '');
  status_filter public.loan_status;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  if status_text is not null and not status_text = any (enum_range(null::public.loan_status)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'status'));
  end if;

  status_filter := status_text::public.loan_status;

  with filtered as (
    select l
    from app.loan_query l
    where status_filter is null or l.status = status_filter
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.to_loan(paged.l) order by (paged.l).created_at desc, (paged.l).id desc)
      from (
        select f.l
        from filtered f
        order by (f.l).created_at desc, (f.l).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(app.with_installments(items), total, bounds.page, bounds.page_size);
end;
$$;

create function app.get_loan_schedule(id uuid)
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

  if actor.active_role <> 'owner' and loan.employee_id <> actor.id then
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

create function app.release_loan(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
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

  perform app.create_expense(jsonb_build_object(
    'categoryId', category_id,
    'amount', loan.principal,
    'note', case when loan.type = 'advance' then 'Advance' else 'Loan' end || ' — ' || loan.employee_name
  ));

  insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid, pay_run_id)
  select d.loan_id, d.seq, d.due, d.principal_part, d.interest_part, d.paid, d.pay_run_id
  from app.dated_schedule(loan, app.manila_today()) d;

  return app.get_loan(release_loan.id);
end;
$$;

create function app.reject_loan(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  reason text;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  reason := app.reject_reason(body);

  perform app.lock_requested_loan(reject_loan.id);

  update public.loans l
  set status = 'rejected', decision_reason = reason, approved_by = actor.id, decided_at = app.now()
  where l.id = reject_loan.id;

  return app.get_loan(reject_loan.id);
end;
$$;

create function api.request_loan(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.request_loan(body)
$$;

create function api.list_loans(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_loans(query)
$$;

create function api.get_loan_schedule(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_loan_schedule(id)
$$;

create function api.release_loan(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.release_loan(id, body)
$$;

create function api.reject_loan(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.reject_loan(id, body)
$$;

revoke all on app.loan_query from public, anon, authenticated;

revoke execute on function
  app.to_loan(app.loan_query),
  app.to_installment(public.installments),
  app.schedule(integer, numeric, public.loan_method, integer),
  app.dated_schedule(app.loan_query, date),
  app.with_installments(jsonb),
  app.get_loan(uuid),
  app.lock_requested_loan(uuid)
from public, anon, authenticated;

revoke execute on function
  app.request_loan(jsonb),
  app.list_loans(jsonb),
  app.get_loan_schedule(uuid),
  app.release_loan(uuid, jsonb),
  app.reject_loan(uuid, jsonb),
  api.request_loan(jsonb),
  api.list_loans(jsonb),
  api.get_loan_schedule(uuid),
  api.release_loan(uuid, jsonb),
  api.reject_loan(uuid, jsonb)
from public, anon;

grant execute on function
  app.request_loan(jsonb),
  app.list_loans(jsonb),
  app.get_loan_schedule(uuid),
  app.release_loan(uuid, jsonb),
  app.reject_loan(uuid, jsonb),
  api.request_loan(jsonb),
  api.list_loans(jsonb),
  api.get_loan_schedule(uuid),
  api.release_loan(uuid, jsonb),
  api.reject_loan(uuid, jsonb)
to authenticated;
