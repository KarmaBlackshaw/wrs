create function app.digest_day(day date)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  start_ts timestamptz := app.manila_day_start(day);
  end_ts timestamptz := app.manila_day_start(day + 1);
  as_of timestamptz := least(end_ts - interval '1 millisecond', app.now());
  as_of_day date := app.manila_date(as_of);
  day_range jsonb := jsonb_build_object('from', day::text, 'to', day::text);
  sales jsonb;
  credit jsonb;
  sales_total bigint;
  credit_total bigint;
  collections bigint;
  expenses_total bigint;
  cashier_var bigint;
  rider_var bigint;
  low_stock_count integer;
  maintenance_due_count integer;
  reminder_days integer;
  tests_due_count integer;
begin
  sales := app.list_sales(day_range || '{"page":1,"pageSize":1}'::jsonb);
  credit := app.list_sales(day_range || '{"paymentType":"credit","page":1,"pageSize":1}'::jsonb);
  sales_total := coalesce((sales -> 'totals' ->> 'amount')::bigint, 0);
  credit_total := coalesce((credit -> 'totals' ->> 'amount')::bigint, 0);

  select coalesce(sum(p.amount), 0)::bigint
  into collections
  from public.payments p
  where p.voided_at is null
    and p.created_at >= start_ts
    and p.created_at < end_ts;

  expenses_total := coalesce((app.report_expenses_summary(day_range) ->> 'value')::bigint, 0);
  cashier_var := coalesce((app.report_cashier_variance_summary(day_range) ->> 'value')::bigint, 0);
  rider_var := coalesce((app.report_rider_reconciliation_summary(day_range) ->> 'value')::bigint, 0);

  select count(*)::integer
  into low_stock_count
  from jsonb_array_elements(app.list_consumables()) as c (elem)
  where c.elem ->> 'stockStatus' = 'reorder';

  select count(*)::integer
  into maintenance_due_count
  from jsonb_array_elements(app.maintenance_as_of(as_of)) as m (elem)
  where m.elem ->> 'status' <> 'ok';

  reminder_days := coalesce((app.value_at('labTest.reminderDays', as_of) #>> '{}')::integer, 0);

  select count(*)::integer
  into tests_due_count
  from (
    select distinct on (l.type) l.next_due
    from public.lab_tests l
    where l.date <= as_of_day
    order by l.type, l.date desc, l.created_at desc, l.id desc
  ) latest
  where latest.next_due < as_of_day
    or latest.next_due - reminder_days <= as_of_day;

  return jsonb_build_object(
    'date', day::text,
    'salesCash', sales_total - credit_total,
    'salesCredit', credit_total,
    'collections', collections,
    'expenses', expenses_total,
    'variances', cashier_var + rider_var,
    'lowStockCount', low_stock_count,
    'maintenanceDueCount', maintenance_due_count,
    'testsDueCount', tests_due_count
  );
end;
$$;

create function app.list_digest_days(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  today date;
  last_day date;
  d date;
  days jsonb := '[]'::jsonb;
begin
  perform app.require_role('owner');

  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
  today := app.manila_today();
  last_day := least(range_to, today);

  if range_from <= last_day then
    for d in
      select g.day::date
      from generate_series(range_from::timestamp, last_day::timestamp, interval '1 day') as g (day)
      order by g.day
    loop
      days := days || jsonb_build_array(app.digest_day(d));
    end loop;
  end if;

  return days;
end;
$$;

create function app.get_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today date;
  day jsonb;
  open_shortages integer;
  pending_approvals integer;
  overdue_customers integer;
  tds_out_of_range integer;
begin
  perform app.require_role('owner');

  today := app.manila_today();
  day := app.digest_day(today);

  select count(*)::integer
  into open_shortages
  from public.shortages s
  where s.deducted_run_id is null
    and s.dismissed_at is null;

  pending_approvals := coalesce((app.list_approvals('{"status":"pending","page":1,"pageSize":1}'::jsonb) ->> 'total')::integer, 0);
  overdue_customers := coalesce((app.list_customers('{"show":"overdue","page":1,"pageSize":1}'::jsonb) ->> 'total')::integer, 0);

  select count(*)::integer
  into tds_out_of_range
  from public.water_readings w
  where w.at >= app.manila_day_start(today)
    and w.at < app.manila_day_start(today + 1)
    and coalesce((app.water_reading_json(w.id) ->> 'isOutOfRange')::boolean, false);

  return jsonb_build_object(
    'today', day,
    'alerts', jsonb_build_array(
      jsonb_build_object('kind', 'low_stock', 'count', (day ->> 'lowStockCount')::integer),
      jsonb_build_object('kind', 'maintenance_due', 'count', (day ->> 'maintenanceDueCount')::integer),
      jsonb_build_object('kind', 'tests_due', 'count', (day ->> 'testsDueCount')::integer),
      jsonb_build_object('kind', 'open_shortages', 'count', open_shortages),
      jsonb_build_object('kind', 'pending_approvals', 'count', pending_approvals),
      jsonb_build_object('kind', 'overdue_customers', 'count', overdue_customers),
      jsonb_build_object('kind', 'tds_out_of_range', 'count', tds_out_of_range)
    )
  );
end;
$$;

create function api.list_digest_days(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_digest_days(query)
$$;

create function api.get_dashboard()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_dashboard()
$$;

revoke execute on function app.digest_day(date) from public, anon, authenticated;

revoke execute on function app.list_digest_days(jsonb) from public, anon;
revoke execute on function app.get_dashboard() from public, anon;
grant execute on function app.list_digest_days(jsonb) to authenticated;
grant execute on function app.get_dashboard() to authenticated;

revoke execute on function api.list_digest_days(jsonb) from public, anon;
revoke execute on function api.get_dashboard() from public, anon;
grant execute on function api.list_digest_days(jsonb) to authenticated;
grant execute on function api.get_dashboard() to authenticated;
