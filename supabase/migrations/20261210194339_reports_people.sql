create function app.report_rider_reconciliation(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', app.manila_date(t.loaded_at)::text,
        'rider', t.rider_name,
        'status', app.label('trip_status', t.status::text),
        'loaded', coalesce(tl.loaded, 0),
        'delivered', coalesce(dl.delivered, 0),
        'returnedFull', coalesce(tl.returned_full, 0),
        'returnedEmpty', coalesce(tl.returned_empty, 0),
        'expectedCash', t.expected_cash,
        'cashRemitted', t.cash_remitted,
        'cashVariance', t.cash_variance
      )
      order by t.loaded_at desc, t.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from app.trip_v t
  left join (
    select
      l.trip_id,
      sum(l.loaded)::bigint as loaded,
      sum(l.returned_full)::bigint as returned_full,
      sum(l.returned_empty)::bigint as returned_empty
    from public.trip_lines l
    group by l.trip_id
  ) tl on tl.trip_id = t.id
  left join (
    select d.trip_id, sum(dl.qty)::bigint as delivered
    from public.delivery_lines dl
    join public.deliveries d on d.id = dl.delivery_id
    where d.voided_at is null
    group by d.trip_id
  ) dl on dl.trip_id = t.id
  where t.loaded_at >= app.manila_day_start(range_from)
    and t.loaded_at < app.manila_day_start(range_to + 1);

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'date', 'label', 'Date', 'align', 'left', 'format', 'date'),
      jsonb_build_object('key', 'rider', 'label', 'Rider', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'status', 'label', 'Status', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'loaded', 'label', 'Loaded', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'delivered', 'label', 'Delivered', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'returnedFull', 'label', 'Returned full', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'returnedEmpty', 'label', 'Returned empty', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'expectedCash', 'label', 'Expected cash', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'cashRemitted', 'label', 'Cash remitted', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'cashVariance', 'label', 'Cash variance', 'align', 'right', 'format', 'money')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_rider_reconciliation_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  total_variance bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(sum(coalesce(t.cash_variance, 0)), 0)::bigint, count(*)
  into total_variance, total_count
  from app.trip_v t
  where t.loaded_at >= app.manila_day_start(range_from)
    and t.loaded_at < app.manila_day_start(range_to + 1);

  return jsonb_build_object(
    'slug', 'rider-reconciliation',
    'value', total_variance,
    'count', total_count,
    'tone', case when total_variance <> 0 then 'warn' else 'default' end
  );
end;
$$;

create function app.report_shortages(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', app.manila_date(s.created_at)::text,
        'employee', app.full_name(e.first_name, e.last_name),
        'source', app.label('shortage_source', s.source::text),
        'cash', s.cash,
        'containers', s.containers,
        'status', case app.shortage_status(s.deducted_run_id, s.dismissed_at)
          when 'pending' then case when s.excluded_run_id is null then 'Pending' else 'Excluded' end
          when 'deducted' then 'Deducted'
          else 'Dismissed'
        end
      )
      order by s.created_at desc, s.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from public.shortages s
  join public.employees e on e.id = s.employee_id
  where s.created_at >= app.manila_day_start(range_from)
    and s.created_at < app.manila_day_start(range_to + 1);

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'date', 'label', 'Date', 'align', 'left', 'format', 'date'),
      jsonb_build_object('key', 'employee', 'label', 'Employee', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'source', 'label', 'Source', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'cash', 'label', 'Cash', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'containers', 'label', 'Containers', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'status', 'label', 'Status', 'align', 'left', 'format', 'text')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_shortages_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  pending_count bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select
    count(*) filter (where app.shortage_status(s.deducted_run_id, s.dismissed_at) = 'pending'),
    count(*)
  into pending_count, total_count
  from public.shortages s
  where s.created_at >= app.manila_day_start(range_from)
    and s.created_at < app.manila_day_start(range_to + 1);

  return jsonb_build_object(
    'slug', 'shortages',
    'value', pending_count,
    'count', total_count,
    'tone', case when pending_count > 0 then 'warn' else 'default' end
  );
end;
$$;

create function app.report_loan_balances(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  end_ts timestamptz;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
  end_ts := app.manila_day_start(range_to + 1);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'employee', b.employee_name,
        'type', app.label('loan_type', b.type::text),
        'principal', b.principal,
        'status', app.label('loan_status', b.status::text),
        'balance', b.balance
      )
      order by b.released_at desc, b.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from (
    select
      l.id,
      l.employee_name,
      l.type,
      l.principal,
      l.status,
      l.released_at,
      l.principal::bigint - coalesce(
        (
          select sum(i.principal_part)
          from public.installments i
          left join public.pay_runs r on r.id = i.pay_run_id
          where i.loan_id = l.id
            and i.paid
            and (r.finalized_at is null or r.finalized_at < end_ts)
        ),
        0
      )::bigint as balance
    from app.loan_query l
    where l.released_at < end_ts
  ) b
  where b.balance > 0;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'employee', 'label', 'Employee', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'type', 'label', 'Type', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'principal', 'label', 'Principal', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'status', 'label', 'Status', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'balance', 'label', 'Balance', 'align', 'right', 'format', 'money')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_loan_balances_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  rows jsonb;
  total_balance bigint;
begin
  rows := app.report_loan_balances(query) -> 'rows';

  select coalesce(sum((r.elem ->> 'balance')::bigint), 0)::bigint
  into total_balance
  from jsonb_array_elements(rows) as r (elem);

  return jsonb_build_object(
    'slug', 'loan-balances',
    'value', total_balance,
    'count', jsonb_array_length(rows),
    'tone', 'default'
  );
end;
$$;

revoke execute on function app.report_rider_reconciliation(jsonb) from public, anon, authenticated;
revoke execute on function app.report_rider_reconciliation_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_shortages(jsonb) from public, anon, authenticated;
revoke execute on function app.report_shortages_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_loan_balances(jsonb) from public, anon, authenticated;
revoke execute on function app.report_loan_balances_summary(jsonb) from public, anon, authenticated;
