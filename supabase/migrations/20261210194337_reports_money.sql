create function app.report_sales(query jsonb default '{}')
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
        'date', app.iso(s.created_at),
        'type', app.label('sale_source', s.source),
        'customer', coalesce(s.customer_name, 'Walk-in customer'),
        'amount', s.amount,
        'payment', app.label('payment', s.payment_type::text),
        'status', case
          when s.voided_at is not null then 'Voided'
          when exists (
            select 1
            from public.voids v
            where v.ref_type = s.void_ref_type and v.ref_id = s.id and v.status = 'pending'
          ) then 'Void pending'
          else 'Completed'
        end
      )
      order by s.created_at desc, s.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from app.sale_v s
  where s.created_at >= app.manila_day_start(range_from)
    and s.created_at < app.manila_day_start(range_to + 1);

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'date', 'label', 'Date', 'align', 'left', 'format', 'datetime'),
      jsonb_build_object('key', 'type', 'label', 'Type', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'customer', 'label', 'Customer', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'amount', 'label', 'Amount', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'payment', 'label', 'Payment', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'status', 'label', 'Status', 'align', 'left', 'format', 'text')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_sales_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  total_amount bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(sum(s.amount), 0)::bigint, count(*)
  into total_amount, total_count
  from app.sale_v s
  where s.created_at >= app.manila_day_start(range_from)
    and s.created_at < app.manila_day_start(range_to + 1)
    and s.voided_at is null;

  return jsonb_build_object('slug', 'sales', 'value', total_amount, 'count', total_count, 'tone', 'default');
end;
$$;

create function app.report_expenses(query jsonb default '{}')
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
        'date', x.date::text,
        'category', x.category_name,
        'amount', x.amount,
        'paidBy', x.paid_by_name,
        'source', app.label('expense_source', x.source::text),
        'note', x.note
      )
      order by x.date desc, x.created_at desc, x.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from app.expense_v x
  where x.deleted_at is null
    and x.date >= range_from
    and x.date <= range_to;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'date', 'label', 'Date', 'align', 'left', 'format', 'date'),
      jsonb_build_object('key', 'category', 'label', 'Category', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'amount', 'label', 'Amount', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'paidBy', 'label', 'Paid by', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'source', 'label', 'Source', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'note', 'label', 'Note', 'align', 'left', 'format', 'text')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_expenses_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  total_amount bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(sum(x.amount), 0)::bigint, count(*)
  into total_amount, total_count
  from public.expenses x
  where x.deleted_at is null
    and x.date >= range_from
    and x.date <= range_to;

  return jsonb_build_object('slug', 'expenses', 'value', total_amount, 'count', total_count, 'tone', 'default');
end;
$$;

create function app.report_monthly_profit(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  m_start date;
  m_end date;
  c_from date;
  c_to date;
  c_query jsonb;
  sales_total bigint;
  expenses_total bigint;
  rows jsonb := '[]'::jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  if range_from <= range_to then
    for m_start in
      select g.d::date
      from generate_series(
        date_trunc('month', range_from::timestamp),
        date_trunc('month', range_to::timestamp),
        interval '1 month'
      ) as g (d)
      order by g.d
    loop
      m_end := (m_start + interval '1 month' - interval '1 day')::date;
      c_from := greatest(range_from, m_start);
      c_to := least(range_to, m_end);
      c_query := jsonb_build_object('from', c_from::text, 'to', c_to::text);

      sales_total := coalesce((app.report_sales_summary(c_query) ->> 'value')::bigint, 0);
      expenses_total := coalesce((app.report_expenses_summary(c_query) ->> 'value')::bigint, 0);

      rows := rows || jsonb_build_array(
        jsonb_build_object(
          'month', to_char(m_start, 'YYYY-MM'),
          'sales', sales_total,
          'expenses', expenses_total,
          'profit', sales_total - expenses_total
        )
      );
    end loop;
  end if;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'month', 'label', 'Month', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'sales', 'label', 'Sales', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'expenses', 'label', 'Expenses', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'profit', 'label', 'Profit', 'align', 'right', 'format', 'money')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_monthly_profit_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  rows jsonb;
  total_profit bigint;
  month_count integer;
begin
  rows := app.report_monthly_profit(query) -> 'rows';
  month_count := jsonb_array_length(rows);

  select coalesce(sum((r.elem ->> 'profit')::bigint), 0)::bigint
  into total_profit
  from jsonb_array_elements(rows) as r (elem);

  return jsonb_build_object(
    'slug', 'monthly-profit',
    'value', total_profit,
    'count', month_count,
    'tone', case when total_profit < 0 then 'warn' else 'default' end
  );
end;
$$;

create function app.report_cashier_variance(query jsonb default '{}')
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
        'opened', ds.summary ->> 'openedAt',
        'cashier', ds.summary ->> 'cashierName',
        'opening', ds.summary -> 'openingCash',
        'expected', ds.summary -> 'expectedCash',
        'counted', ds.summary -> 'countedCash',
        'variance', ds.summary -> 'variance'
      )
      order by ds.opened_at desc, ds.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from (
    select s.id, s.opened_at, app.drawer_summary(s) as summary
    from app.drawer_session_query s
    where s.opened_at >= app.manila_day_start(range_from)
      and s.opened_at < app.manila_day_start(range_to + 1)
  ) ds;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'opened', 'label', 'Opened', 'align', 'left', 'format', 'datetime'),
      jsonb_build_object('key', 'cashier', 'label', 'Cashier', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'opening', 'label', 'Opening', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'expected', 'label', 'Expected', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'counted', 'label', 'Counted', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'variance', 'label', 'Variance', 'align', 'right', 'format', 'money')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_cashier_variance_summary(query jsonb default '{}')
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

  select coalesce(sum(s.variance), 0)::bigint, count(*)
  into total_variance, total_count
  from public.drawer_sessions s
  where s.opened_at >= app.manila_day_start(range_from)
    and s.opened_at < app.manila_day_start(range_to + 1)
    and s.closed_at is not null;

  return jsonb_build_object(
    'slug', 'cashier-variance',
    'value', total_variance,
    'count', total_count,
    'tone', case when total_variance <> 0 then 'warn' else 'default' end
  );
end;
$$;

create function app.report_payroll_summary(query jsonb default '{}')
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
        'period', r.period_start::text || ' - ' || r.period_end::text,
        'employee', app.full_name(e.first_name, e.last_name),
        'base', l.base,
        'incentive', l.incentive,
        'deductions', coalesce(
          (
            select sum((d.elem ->> 'amount')::bigint)
            from jsonb_array_elements(l.deductions) as d (elem)
          ),
          0
        ),
        'net', l.net
      )
      order by r.period_start desc, r.id, e.last_name collate "und-x-icu", e.first_name collate "und-x-icu", e.id
    ),
    '[]'::jsonb
  )
  into rows
  from public.pay_lines l
  join public.pay_runs r on r.id = l.run_id
  join public.employees e on e.id = l.employee_id
  where r.status = 'finalized'
    and r.period_start <= range_to
    and r.period_end >= range_from;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'period', 'label', 'Period', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'employee', 'label', 'Employee', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'base', 'label', 'Base', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'incentive', 'label', 'Incentive', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'deductions', 'label', 'Deductions', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'net', 'label', 'Net', 'align', 'right', 'format', 'money')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_payroll_summary_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  total_net bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(sum(l.net), 0)::bigint, count(*)
  into total_net, total_count
  from public.pay_lines l
  join public.pay_runs r on r.id = l.run_id
  where r.status = 'finalized'
    and r.period_start <= range_to
    and r.period_end >= range_from;

  return jsonb_build_object('slug', 'payroll-summary', 'value', total_net, 'count', total_count, 'tone', 'default');
end;
$$;

revoke execute on function app.report_sales(jsonb) from public, anon, authenticated;
revoke execute on function app.report_sales_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_expenses(jsonb) from public, anon, authenticated;
revoke execute on function app.report_expenses_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_monthly_profit(jsonb) from public, anon, authenticated;
revoke execute on function app.report_monthly_profit_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_cashier_variance(jsonb) from public, anon, authenticated;
revoke execute on function app.report_cashier_variance_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_payroll_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_payroll_summary_summary(jsonb) from public, anon, authenticated;
